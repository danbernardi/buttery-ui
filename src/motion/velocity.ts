/**
 * Estimates pointer velocity from recent samples. Uses only the last `window`
 * ms, so a drag that stops before release reads as zero velocity instead of
 * carrying stale speed from earlier in the gesture.
 */
export interface VelocityTracker {
  add(time: number, position: number): void;
  /** Units per second at `now`. */
  velocity(now: number): number;
  reset(): void;
}

export function createVelocityTracker(window = 80): VelocityTracker {
  let samples: { t: number; x: number }[] = [];
  return {
    add(t, x) {
      samples.push({ t, x });
      // Keep a little history beyond the window for the oldest reference point.
      while (samples.length > 2 && samples[1].t < t - window) samples.shift();
    },
    velocity(now) {
      const recent = samples.filter((s) => s.t >= now - window);
      if (recent.length < 2) return 0;
      const first = recent[0];
      const last = recent[recent.length - 1];
      const dt = last.t - first.t;
      return dt > 0 ? ((last.x - first.x) / dt) * 1000 : 0;
    },
    reset() {
      samples = [];
    },
  };
}
