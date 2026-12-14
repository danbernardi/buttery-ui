import type { Offset } from './gesture.js';

/** How far back, in milliseconds, the pointer's movement counts toward its velocity. */
const WINDOW = 80;

/**
 * Measures pointer velocity from recent samples (internal). Only the last {@link WINDOW} ms
 * count, so a pointer held still before Release reads as zero velocity instead of carrying
 * stale speed from earlier in the gesture.
 */
export function velocityTracker() {
  let samples: { t: number; x: number; y: number }[] = [];
  return {
    /** Records the pointer at (`x`, `y`) at time `t`, in milliseconds. */
    add(t: number, x: number, y: number) {
      samples.push({ t, x, y });
      // Keep one sample older than the window, as the oldest reference point.
      while (samples.length > 2 && samples[1].t < t - WINDOW) samples.shift();
    },
    /** The velocity at time `now`, in units per second along each axis. */
    velocity(now: number): Offset {
      const recent = samples.filter((sample) => sample.t >= now - WINDOW);
      const first = recent[0];
      const last = recent[recent.length - 1];
      const dt = recent.length < 2 ? 0 : last.t - first.t;
      return dt > 0 ? { x: ((last.x - first.x) / dt) * 1000, y: ((last.y - first.y) / dt) * 1000 } : { x: 0, y: 0 };
    },
    /** Forgets every sample. */
    reset() {
      samples = [];
    },
  };
}
