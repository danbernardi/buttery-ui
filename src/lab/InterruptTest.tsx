import { useEffect, useRef, useState } from 'react';
import { Switch } from '../components/Switch/Switch';
import { springs, type SpringConfig } from '../motion';
import { cn } from '../utils';

const WINDOW_MS = 1600;

/**
 * Samples the thumb's real on-screen position every frame and plots it.
 * It measures the DOM rather than reading the spring, so CSS and spring
 * switches are judged by exactly the same instrument.
 */
function PositionGraph({ target, color, clicks }: { target: React.RefObject<HTMLElement | null>; color: string; clicks: React.RefObject<number[]> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const samples: { t: number; p: number }[] = [];
    let raf = 0;

    const loop = (now: number) => {
      const root = target.current?.querySelector<HTMLElement>('[role="switch"]');
      const thumb = root?.querySelector<HTMLElement>(':scope > span');
      if (root && thumb) {
        const r = root.getBoundingClientRect();
        const t = thumb.getBoundingClientRect();
        const start = r.left + thumb.offsetLeft + thumb.offsetWidth / 2;
        const travel = root.clientWidth - thumb.offsetWidth - 2 * thumb.offsetLeft;
        samples.push({ t: now, p: (t.left + t.width / 2 - start) / travel });
      }
      while (samples.length && samples[0].t < now - WINDOW_MS) samples.shift();

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // -0.4..1.4 leaves room to see overshoot past on/off.
      const y = (p: number) => h - ((p + 0.4) / 1.8) * h;
      const x = (t: number) => w - ((now - t) / WINDOW_MS) * w;

      // on / off guides
      ctx.strokeStyle = 'rgba(128,128,128,0.25)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      for (const p of [0, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, y(p));
        ctx.lineTo(w, y(p));
        ctx.stroke();
      }
      // click markers
      ctx.strokeStyle = 'rgba(128,128,128,0.6)';
      for (const c of clicks.current) {
        if (c < now - WINDOW_MS) continue;
        ctx.beginPath();
        ctx.moveTo(x(c), 4);
        ctx.lineTo(x(c), h - 4);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      samples.forEach((s, i) => (i ? ctx.lineTo(x(s.t), y(s.p)) : ctx.moveTo(x(s.t), y(s.p))));
      ctx.stroke();

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [target, color, clicks]);

  return <canvas ref={canvasRef} className="h-44 w-full" aria-hidden />;
}

/** The control group: a plain CSS-transition switch, same size as ours. */
function CssSwitch({ checked, onCheckedChange, duration }: { checked: boolean; onCheckedChange: (v: boolean) => void; duration: number }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="CSS transition switch"
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200',
        checked ? 'bg-neutral-900' : 'bg-neutral-300',
      )}
    >
      <span
        className="block size-6 rounded-full bg-white shadow-sm"
        style={{
          transform: `translateX(${checked ? 20 : 0}px)`,
          transition: `transform ${duration}ms ease`,
        }}
      />
    </button>
  );
}

export interface InterruptTestProps {
  /** Spring used by the Buttery switch. */
  spring?: SpringConfig;
  /** When the auto-interrupt clicks again, in ms after the first click. */
  interruptAfter?: number;
  /** Duration of the CSS transition, in ms. */
  cssDuration?: number;
}

export function InterruptTest({ spring = springs.softened, interruptAfter = 120, cssDuration = 300 }: InterruptTestProps) {
  const [cssOn, setCssOn] = useState(false);
  const [butteryOn, setButteryOn] = useState(false);
  const cssRef = useRef<HTMLDivElement>(null);
  const butteryRef = useRef<HTMLDivElement>(null);
  const cssClicks = useRef<number[]>([]);
  const butteryClicks = useRef<number[]>([]);

  const toggleCss = (v: boolean) => {
    cssClicks.current.push(performance.now());
    setCssOn(v);
  };
  const toggleButtery = (v: boolean) => {
    butteryClicks.current.push(performance.now());
    setButteryOn(v);
  };

  const clickBoth = () => {
    cssRef.current?.querySelector<HTMLElement>('[role="switch"]')?.click();
    butteryRef.current?.querySelector<HTMLElement>('[role="switch"]')?.click();
  };

  const autoInterrupt = () => {
    clickBoth();
    setTimeout(clickBoth, interruptAfter);
  };

  return (
    <div className="w-[880px] font-sans">
      <div className="mb-6 flex items-end justify-between gap-8">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">The interrupt test</h2>
          <p className="mt-1 max-w-md text-sm text-neutral-600">
            Toggle a switch, then click again ~{interruptAfter}ms in. The graph plots the thumb's real position over time.
          </p>
        </div>
        <button
          type="button"
          onClick={autoInterrupt}
          className="shrink-0 cursor-pointer rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white active:scale-95"
        >
          Interrupt both at {interruptAfter}ms
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <section className="rounded-2xl bg-neutral-100 p-6">
          <header className="flex items-baseline justify-between">
            <h3 className="font-semibold">CSS transition</h3>
            <code className="text-xs text-neutral-500">transform {cssDuration}ms ease</code>
          </header>
          <div ref={cssRef} className="my-6 flex justify-center">
            <CssSwitch checked={cssOn} onCheckedChange={toggleCss} duration={cssDuration} />
          </div>
          <PositionGraph target={cssRef} color="#111" clicks={cssClicks} />
        </section>

        <section className="rounded-2xl bg-neutral-950 p-6 text-white">
          <header className="flex items-baseline justify-between">
            <h3 className="font-semibold">Buttery spring</h3>
            <code className="text-xs text-amber-400">
              k{spring.stiffness} · c{spring.damping} · m{spring.mass ?? 1}
            </code>
          </header>
          <div ref={butteryRef} className="my-6 flex justify-center">
            <Switch
              aria-label="Buttery spring switch"
              checked={butteryOn}
              onCheckedChange={toggleButtery}
              spring={spring}
              className="bg-neutral-700"
              fillClassName="bg-amber-400"
            />
          </div>
          <PositionGraph target={butteryRef} color="#fbbf24" clicks={butteryClicks} />
        </section>
      </div>
    </div>
  );
}
