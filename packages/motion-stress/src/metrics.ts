import type { Scheduler } from '@buttery-ui/motion';

/**
 * A Scheduler that times the library's frame callback. Every Spring on one scheduler shares
 * one frame loop, so this is exactly the library's JS per frame: solving each moving Spring,
 * recomputing Derived values, and draw()'s style writes. Browser style/layout/paint come after.
 */
export function createInstrumentedScheduler() {
  let pending = 0;
  const scheduler: Scheduler = {
    requestFrame(callback) {
      requestAnimationFrame((time) => {
        const t0 = performance.now();
        try {
          callback(time);
        } finally {
          pending += performance.now() - t0;
        }
      });
    },
    now: () => performance.now(),
  };
  return {
    scheduler,
    /** The library time recorded since the last take. */
    take() {
      const ms = pending;
      pending = 0;
      return ms;
    },
  };
}

export interface FrameSample {
  /** rAF timestamp delta since the previous frame. */
  interval: number;
  /** Library (or baseline engine) JS in this frame. */
  engine: number;
  /** Retargets: the workload's setTarget calls. */
  drive: number;
  /** Canvas painting, when the renderer is canvas. */
  paint: number;
}

export interface LongFrame {
  start: number;
  duration: number;
  /** Time spent in rendering (style, layout, paint), from renderStart to the end. */
  render: number;
  /** Style and layout alone, from styleAndLayoutStart to the end. */
  styleLayout: number;
}

export interface Summary {
  seconds: number;
  frames: number;
  fps: number;
  intervalP50: number;
  intervalP95: number;
  intervalP99: number;
  /** Frames the display showed without a new one from us, over frames it could have shown. */
  droppedPct: number;
  engineAvg: number;
  engineP95: number;
  driveAvg: number;
  paintAvg: number;
  longFrames: number;
  longRenderAvg: number;
  longStyleLayoutAvg: number;
}

const percentile = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Collects frame samples and long-animation-frame entries, and summarizes any window of them. */
export function createRecorder(refreshInterval: () => number) {
  let samples: { at: number; s: FrameSample }[] = [];
  let longFrames: LongFrame[] = [];

  const loafSupported = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame');
  if (loafSupported) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { renderStart: number; styleAndLayoutStart: number })[]) {
        const end = e.startTime + e.duration;
        longFrames.push({
          start: e.startTime,
          duration: e.duration,
          render: e.renderStart ? end - e.renderStart : 0,
          styleLayout: e.styleAndLayoutStart ? end - e.styleAndLayoutStart : 0,
        });
      }
    }).observe({ type: 'long-animation-frame', buffered: false });
  }

  return {
    loafSupported,
    push(at: number, s: FrameSample) {
      samples.push({ at, s });
      // Keep a bounded history: a minute at 240 Hz is plenty.
      if (samples.length > 15000) samples = samples.slice(-12000);
      if (longFrames.length > 2000) longFrames = longFrames.slice(-1500);
    },
    reset() {
      samples = [];
      longFrames = [];
    },
    summarize(sinceMs?: number): Summary {
      const now = performance.now();
      const from = sinceMs === undefined ? -Infinity : now - sinceMs;
      const win = samples.filter((x) => x.at >= from).map((x) => x.s);
      const lf = longFrames.filter((x) => x.start >= from);
      const intervals = win.map((s) => s.interval).sort((a, b) => a - b);
      const engines = win.map((s) => s.engine).sort((a, b) => a - b);
      const total = win.reduce((a, s) => a + s.interval, 0);
      const ri = refreshInterval();
      const missed = win.reduce((a, s) => a + Math.max(0, Math.round(s.interval / ri) - 1), 0);
      const possible = total / ri;
      return {
        seconds: total / 1000,
        frames: win.length,
        fps: total ? (win.length * 1000) / total : 0,
        intervalP50: percentile(intervals, 0.5),
        intervalP95: percentile(intervals, 0.95),
        intervalP99: percentile(intervals, 0.99),
        droppedPct: possible ? (missed / possible) * 100 : 0,
        engineAvg: avg(engines),
        engineP95: percentile(engines, 0.95),
        driveAvg: avg(win.map((s) => s.drive)),
        paintAvg: avg(win.map((s) => s.paint)),
        longFrames: lf.length,
        longRenderAvg: avg(lf.map((x) => x.render)),
        longStyleLayoutAvg: avg(lf.map((x) => x.styleLayout)),
      };
    },
  };
}

/** The display's frame interval, from the median of idle rAF deltas. */
export async function measureRefreshInterval(frames = 40): Promise<number> {
  const deltas: number[] = [];
  let last = await new Promise<number>((r) => requestAnimationFrame(r));
  for (let i = 0; i < frames; i++) {
    const t = await new Promise<number>((r) => requestAnimationFrame(r));
    deltas.push(t - last);
    last = t;
  }
  deltas.sort((a, b) => a - b);
  return deltas[Math.floor(deltas.length / 2)];
}
