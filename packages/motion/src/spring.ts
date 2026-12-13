/**
 * Closed-form damped harmonic oscillator.
 *
 * We solve m·x'' = -k·(x - target) - c·x' analytically instead of stepping it,
 * so the position at time t is exact no matter how often (or how unevenly)
 * frames arrive. Retargeting samples the current position + velocity and
 * restarts the analytic curve from there, so momentum carries through.
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass?: number;
}

export interface SpringSample {
  position: number;
  velocity: number;
}

export interface SpringPrecision {
  /** Distance from target considered "arrived" (in the value's own units). */
  restDelta?: number;
  /** Speed considered "stopped" (units per second). */
  restSpeed?: number;
}

/**
 * Solve the spring for displacement d0 (= from - target) and initial velocity v0
 * after t seconds. Returns displacement + velocity (units/s).
 */
export function solveSpring(
  { stiffness: k, damping: c, mass: m = 1 }: SpringConfig,
  d0: number,
  v0: number,
  t: number,
): SpringSample {
  const w0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  if (Math.abs(zeta - 1) < 1e-6) {
    // Critically damped
    const b = v0 + w0 * d0;
    const e = Math.exp(-w0 * t);
    return { position: e * (d0 + b * t), velocity: e * (v0 - w0 * b * t) };
  }

  if (zeta < 1) {
    // Underdamped: oscillates around the target
    const a = zeta * w0;
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const e = Math.exp(-a * t);
    const cos = Math.cos(wd * t);
    const sin = Math.sin(wd * t);
    return {
      position: e * (d0 * cos + ((v0 + a * d0) / wd) * sin),
      velocity: e * (v0 * cos - ((a * v0 + w0 * w0 * d0) / wd) * sin),
    };
  }

  // Overdamped: sum of two decaying exponentials
  const s = w0 * Math.sqrt(zeta * zeta - 1);
  const r1 = -zeta * w0 + s;
  const r2 = -zeta * w0 - s;
  const c2 = (v0 - r1 * d0) / (r2 - r1);
  const c1 = d0 - c2;
  const e1 = Math.exp(r1 * t);
  const e2 = Math.exp(r2 * t);
  return { position: c1 * e1 + c2 * e2, velocity: r1 * c1 * e1 + r2 * c2 * e2 };
}

export interface Spring {
  /** Position + velocity at `now` (ms, same clock you pass everywhere else). */
  sample(now: number): SpringSample;
  /** Retarget mid-flight. Keeps current position and velocity unless `velocity` overrides it. */
  setTarget(target: number, now: number, velocity?: number): void;
  /** Swap physics mid-flight without a jump. */
  setConfig(config: SpringConfig, now: number): void;
  /** Teleport, no animation. */
  jump(value: number, now: number): void;
  isAtRest(now: number): boolean;
  readonly target: number;
}

export function createSpring(
  initial: number,
  config: SpringConfig,
  { restDelta = 0.001, restSpeed = 0.01 }: SpringPrecision = {},
): Spring {
  let cfg = config;
  let from = initial;
  let target = initial;
  let v0 = 0;
  let t0 = 0;

  const sample = (now: number): SpringSample => {
    const t = Math.max(0, now - t0) / 1000;
    const { position, velocity } = solveSpring(cfg, from - target, v0, t);
    return { position: target + position, velocity };
  };

  const restart = (now: number, nextVelocity?: number) => {
    const s = sample(now);
    from = s.position;
    v0 = nextVelocity ?? s.velocity;
    t0 = now;
  };

  return {
    sample,
    setTarget(next, now, velocity) {
      restart(now, velocity);
      target = next;
    },
    setConfig(next, now) {
      restart(now);
      cfg = next;
    },
    jump(value, now) {
      from = target = value;
      v0 = 0;
      t0 = now;
    },
    isAtRest(now) {
      const s = sample(now);
      return Math.abs(s.position - target) < restDelta && Math.abs(s.velocity) < restSpeed;
    },
    get target() {
      return target;
    },
  };
}
