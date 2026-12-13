import { useEffect, useRef, useState } from 'react';
import { animationFrameScheduler, spring, type PhysicsSetting, type Scheduler, type Spring } from '@buttery-ui/motion';

const WIDTH = 640;
const HEIGHT = 360;
const TRAIL_MS = 1200;
/** Several visible wobbles, so the momentum carried through a Retarget is easy to see. */
const WOBBLY: PhysicsSetting = { stiffness: 300, damping: 14 };

interface Engine {
  x: Spring;
  y: Spring;
}

export interface InterruptPlaygroundProps {
  /** Physics of both the x and y Springs. */
  setting?: PhysicsSetting;
  /** How long the "Interrupt" button waits before setting the second Target, in ms. */
  interruptAfter?: number;
}

/**
 * The interrupt playground: click to send the dot somewhere, click again while
 * it is still moving. Each click is a Retarget, so the dot curves away from its
 * old path, carrying its momentum, instead of turning a sharp corner.
 *
 * Built only on the public API of `@buttery-ui/motion`: two Springs (x and y)
 * share one scheduler, which wraps the default one to draw after every engine
 * frame. Nothing runs, and nothing re-renders, while the dot is at Rest.
 */
export function InterruptPlayground({ setting = WOBBLY, interruptAfter = 150 }: InterruptPlaygroundProps) {
  const dotRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<SVGPolylineElement>(null);
  /** Positions drawn recently, for the trail. */
  const trail = useRef<{ t: number; x: number; y: number }[]>([]);
  const [engine, setEngine] = useState<Engine | null>(null);
  /** The pending second click of "Interrupt", cancelled by any other input. */
  const pendingInterrupt = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(pendingInterrupt.current), []);

  useEffect(() => {
    const draw = (time: number) => {
      const dot = dotRef.current;
      if (!dot) return;
      const x = next.x.value;
      const y = next.y.value;
      dot.style.transform = `translate(${x}px, ${y}px)`;
      dot.dataset.x = x.toFixed(1);
      dot.dataset.y = y.toFixed(1);
      const points = trail.current;
      points.push({ t: time, x, y });
      while (points.length && points[0].t < time - TRAIL_MS) points.shift();
      trailRef.current?.setAttribute('points', points.map((p) => `${p.x},${p.y}`).join(' '));
    };
    // Frames come from the browser as usual; after the engine's frame, draw what it computed.
    const scheduler: Scheduler = {
      now: animationFrameScheduler.now,
      requestFrame: (callback) =>
        animationFrameScheduler.requestFrame((time) => {
          callback(time);
          draw(time);
        }),
    };
    const next: Engine = {
      x: spring(WIDTH / 2, setting, { scheduler }),
      y: spring(HEIGHT / 2, setting, { scheduler }),
    };
    draw(animationFrameScheduler.now());
    setEngine(next);
    return () => {
      // Park the springs so their last frame draws nothing after unmount.
      next.x.jump(next.x.target);
      next.y.jump(next.y.target);
    };
  }, [setting]);

  const sendTo = (x: number, y: number) => {
    if (!engine) return;
    engine.x.setTarget(x);
    engine.y.setTarget(y);
    const target = targetRef.current;
    if (target) {
      target.style.transform = `translate(${x}px, ${y}px)`;
      target.style.opacity = '1';
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    clearTimeout(pendingInterrupt.current);
    const rect = event.currentTarget.getBoundingClientRect();
    sendTo(event.clientX - rect.left, event.clientY - rect.top);
  };

  const autoInterrupt = () => {
    clearTimeout(pendingInterrupt.current);
    sendTo(WIDTH - 60, 60);
    pendingInterrupt.current = setTimeout(() => sendTo(WIDTH - 60, HEIGHT - 60), interruptAfter);
  };

  const reset = () => {
    clearTimeout(pendingInterrupt.current);
    if (!engine) return;
    engine.x.jump(WIDTH / 2);
    engine.y.jump(HEIGHT / 2);
    trail.current = [];
    if (targetRef.current) targetRef.current.style.opacity = '0';
    const dot = dotRef.current;
    if (dot) {
      dot.style.transform = `translate(${WIDTH / 2}px, ${HEIGHT / 2}px)`;
      dot.dataset.x = (WIDTH / 2).toFixed(1);
      dot.dataset.y = (HEIGHT / 2).toFixed(1);
    }
    trailRef.current?.setAttribute('points', '');
  };

  return (
    <div className="font-sans" style={{ width: WIDTH }}>
      <div className="mb-4 flex items-end justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Interrupt playground</h2>
          <p className="mt-1 max-w-sm text-sm text-neutral-600">
            Click anywhere to send the dot there. Click again while it's moving: it curves away, keeping its momentum.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={reset}
            className="cursor-pointer rounded-full bg-neutral-200 px-4 py-2 text-sm font-medium text-neutral-900 active:scale-95"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={autoInterrupt}
            className="cursor-pointer rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white active:scale-95"
          >
            Interrupt at {interruptAfter}ms
          </button>
        </div>
      </div>

      <div
        role="application"
        aria-label="Playground: click to set the dot's Target"
        onPointerDown={onPointerDown}
        className="relative cursor-crosshair touch-none overflow-hidden rounded-2xl bg-neutral-950 select-none"
        style={{ width: WIDTH, height: HEIGHT }}
      >
        <svg className="pointer-events-none absolute inset-0" width={WIDTH} height={HEIGHT} aria-hidden>
          <polyline ref={trailRef} fill="none" stroke="#fbbf24" strokeOpacity={0.45} strokeWidth={2} strokeLinejoin="round" />
        </svg>
        <div
          ref={targetRef}
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 -mt-3 -ml-3 size-6 rounded-full border-2 border-dashed border-white/50 opacity-0"
        />
        <div
          ref={dotRef}
          data-testid="dot"
          className="pointer-events-none absolute top-0 left-0 -mt-4 -ml-4 size-8 rounded-full bg-amber-400 shadow-lg"
          style={{ transform: `translate(${WIDTH / 2}px, ${HEIGHT / 2}px)` }}
        />
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        <code>
          k{setting.stiffness} · c{setting.damping} · m{setting.mass ?? 1}
        </code>
      </p>
    </div>
  );
}
