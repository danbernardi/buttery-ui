import { useEffect, useRef, useState } from 'react';
import {
  animationFrameScheduler,
  spring,
  timeControl,
  type PhysicsSetting,
  type Scheduler,
  type Spring,
  type TimeControl,
} from '@buttery-ui/motion';
import { CENTER, HEIGHT, WIDTH, retargetPair, translate, type Point, type Random } from './interruptPlaygroundLayout';

const TRAIL_MS = 1200;
/** The Time scale of the "Slow motion" toggle. */
const SLOW_MOTION = 0.25;
/** Several visible wobbles, so the momentum carried through a Retarget is easy to see. */
const WOBBLY: PhysicsSetting = { stiffness: 300, damping: 14 };

/**
 * An x/y pair of Springs, set together by hand. A temporary stand-in until the package
 * has `group()` (ADR 0002): don't copy this as the pattern.
 */
interface Axes {
  x: Spring;
  y: Spring;
}

interface Engine {
  axes: Axes;
  /** Draws the dot (and its trail) where the Springs are now. */
  draw(time: number): void;
}

export interface InterruptPlaygroundProps {
  /** Physics of both the x and y Springs. */
  setting?: PhysicsSetting;
  /** How long the "Retarget at …ms" button waits before setting the second Target, in ms. */
  retargetAfter?: number;
  /**
   * Where the "Retarget at …ms" button gets its randomness: which way the path turns, and how
   * far each Target is nudged from its corner. Defaults to `Math.random`; stories pin it.
   */
  random?: Random;
}

/**
 * The interrupt playground: click to send the dot somewhere, click again while
 * it is still moving. Each click is a Retarget, so the dot curves away from its
 * old path, carrying its momentum, instead of turning a sharp corner.
 *
 * Built only on the public API of `@buttery-ui/motion`: two Springs (x and y)
 * share one scheduler, which wraps the default one to draw after every engine
 * frame. Nothing runs, and nothing re-renders, while the dot is at Rest.
 *
 * Playback controls slow engine time down (a Time scale of 0.25), pause it, and
 * step it one frame at a time, through the scheduler's `timeControl`.
 */
export function InterruptPlayground({ setting = WOBBLY, retargetAfter = 150, random = Math.random }: InterruptPlaygroundProps) {
  const dotRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<SVGPolylineElement>(null);
  /** Positions drawn recently, for the trail. */
  const trail = useRef<(Point & { t: number })[]>([]);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [slowMotion, setSlowMotion] = useState(false);
  const [paused, setPaused] = useState(false);
  /** Engine time of the playground's scheduler: slow motion, pause and step. */
  const time = useRef<TimeControl>(undefined);
  /** The pending second Target of "Retarget at …ms", cancelled by any other input. */
  const pendingRetarget = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(pendingRetarget.current), []);

  useEffect(() => {
    const draw = (time: number) => {
      const dot = dotRef.current;
      if (!dot) return;
      const point = { x: axes.x.value, y: axes.y.value };
      dot.style.transform = translate(point);
      const points = trail.current;
      points.push({ t: time, ...point });
      while (points.length && points[0].t < time - TRAIL_MS) points.shift();
      trailRef.current?.setAttribute('points', points.map((p) => `${p.x},${p.y}`).join(' '));
    };
    // A temporary stand-in until the package has `draw()` (ADR 0001): frames come from the
    // browser as usual, and after the engine's frame we draw what it computed. Don't copy
    // this as the pattern.
    const scheduler: Scheduler = {
      now: animationFrameScheduler.now,
      requestFrame: (callback) =>
        animationFrameScheduler.requestFrame((time) => {
          callback(time);
          draw(time);
        }),
    };
    const axes: Axes = {
      x: spring(CENTER.x, setting, { scheduler }),
      y: spring(CENTER.y, setting, { scheduler }),
    };
    draw(animationFrameScheduler.now());
    time.current = timeControl(scheduler);
    setEngine({ axes, draw });
    return () => {
      // Park the springs so their last frame draws nothing after unmount.
      axes.x.jump(axes.x.target);
      axes.y.jump(axes.y.target);
    };
  }, [setting]);

  // Applies the playback controls, also to a new engine when the setting changes.
  useEffect(() => {
    if (!engine || !time.current) return;
    time.current.timeScale = slowMotion ? SLOW_MOTION : 1;
    if (paused) time.current.pause();
    else time.current.resume();
  }, [engine, slowMotion, paused]);

  const step = () => {
    if (!engine || !time.current) return;
    setPaused(true);
    time.current.step();
    // A step runs its frame right away, not in a browser frame, so draw it here.
    engine.draw(animationFrameScheduler.now());
  };

  const sendTo = ({ x, y }: Point) => {
    if (!engine) return;
    engine.axes.x.setTarget(x);
    engine.axes.y.setTarget(y);
    const target = targetRef.current;
    if (target) {
      target.style.transform = translate({ x, y });
      target.style.opacity = '1';
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    clearTimeout(pendingRetarget.current);
    const rect = event.currentTarget.getBoundingClientRect();
    sendTo({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  };

  const retargetMidFlight = () => {
    clearTimeout(pendingRetarget.current);
    if (!engine) return;
    const [first, second] = retargetPair({ x: engine.axes.x.value, y: engine.axes.y.value }, random);
    sendTo(first);
    pendingRetarget.current = setTimeout(() => sendTo(second), retargetAfter);
  };

  const reset = () => {
    clearTimeout(pendingRetarget.current);
    if (!engine) return;
    engine.axes.x.jump(CENTER.x);
    engine.axes.y.jump(CENTER.y);
    trail.current = [];
    if (targetRef.current) targetRef.current.style.opacity = '0';
    engine.draw(animationFrameScheduler.now());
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
            onClick={retargetMidFlight}
            className="cursor-pointer rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white active:scale-95"
          >
            Retarget at {retargetAfter}ms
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
          role="img"
          aria-label="Dot"
          className="pointer-events-none absolute top-0 left-0 -mt-4 -ml-4 size-8 rounded-full bg-amber-400 shadow-lg"
          style={{ transform: translate(CENTER) }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-4">
        <p className="text-xs text-neutral-500">
          <code>
            k{setting.stiffness} · c{setting.damping} · m{setting.mass ?? 1}
          </code>
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            aria-pressed={slowMotion}
            onClick={() => setSlowMotion(!slowMotion)}
            className="cursor-pointer rounded-full bg-neutral-200 px-3 py-1 text-xs font-medium text-neutral-900 active:scale-95 aria-pressed:bg-amber-400"
          >
            Slow motion ({SLOW_MOTION}×)
          </button>
          <button
            type="button"
            onClick={() => setPaused(!paused)}
            className="cursor-pointer rounded-full bg-neutral-200 px-3 py-1 text-xs font-medium text-neutral-900 active:scale-95"
          >
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={step}
            className="cursor-pointer rounded-full bg-neutral-200 px-3 py-1 text-xs font-medium text-neutral-900 active:scale-95"
          >
            Step
          </button>
        </div>
      </div>
    </div>
  );
}
