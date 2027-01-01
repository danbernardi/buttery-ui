/**
 * Closed-form damped harmonic oscillator (internal).
 *
 * We solve m·x'' = -k·(x - target) - c·x' analytically instead of stepping it,
 * so the position at time t is exact no matter how often (or how unevenly)
 * frames arrive. A Retarget samples the current position + velocity and
 * restarts the analytic curve from there, so momentum carries through.
 */

/** Raw spring physics. Each must be a finite number above 0; anything else throws where it is given. */
export interface PhysicsSetting {
  /** Spring constant k: how hard the spring pulls toward its Target. Above 0. */
  stiffness: number;
  /** Damping coefficient c: how quickly motion is slowed down. Above 0: with none, it would never come to Rest. */
  damping: number;
  /** Mass m of the moving value. Above 0. Defaults to 1. */
  mass?: number;
}

/** Where a moving value is, and how fast it is going (units per second). */
export interface Motion {
  position: number;
  velocity: number;
}

/**
 * The constants of one spring curve: everything its solution depends on except the start
 * (displacement and velocity) and the time. Computed once when a curve starts, by
 * {@link curveFor}, and reused by every {@link solveCurve} on that curve.
 */
export interface Curve {
  /** Which solution applies: underdamped, critically damped or overdamped. */
  readonly regime: 'under' | 'critical' | 'over';
  /** Undamped angular frequency ω0 = √(k/m). */
  readonly w0: number;
  /** Underdamped: decay rate ζ·ω0 (0 otherwise). */
  readonly a: number;
  /** Underdamped: damped angular frequency ω0·√(1 - ζ²) (0 otherwise). */
  readonly wd: number;
  /** Overdamped: the slower-decaying root, -ζ·ω0 + ω0·√(ζ² - 1) (0 otherwise). */
  readonly r1: number;
  /** Overdamped: the faster-decaying root, -ζ·ω0 - ω0·√(ζ² - 1) (0 otherwise). */
  readonly r2: number;
}

/** Computes the constants of a curve under `physics` (see {@link Curve}). */
export function curveFor({ stiffness: k, damping: c, mass: m = 1 }: PhysicsSetting): Curve {
  const w0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  if (Math.abs(zeta - 1) < 1e-6) return { regime: 'critical', w0, a: 0, wd: 0, r1: 0, r2: 0 };
  if (zeta < 1) return { regime: 'under', w0, a: zeta * w0, wd: w0 * Math.sqrt(1 - zeta * zeta), r1: 0, r2: 0 };
  const s = w0 * Math.sqrt(zeta * zeta - 1);
  return { regime: 'over', w0, a: 0, wd: 0, r1: -zeta * w0 + s, r2: -zeta * w0 - s };
}

/**
 * Solve the spring on `curve` for displacement d0 (= from - target) and initial velocity v0
 * after t seconds. Returns the displacement from the Target as `position`.
 */
export function solveCurve({ regime, w0, a, wd, r1, r2 }: Curve, d0: number, v0: number, t: number): Motion {
  if (regime === 'critical') {
    const b = v0 + w0 * d0;
    const e = Math.exp(-w0 * t);
    return { position: e * (d0 + b * t), velocity: e * (v0 - w0 * b * t) };
  }

  if (regime === 'under') {
    // Oscillates around the target
    const e = Math.exp(-a * t);
    const cos = Math.cos(wd * t);
    const sin = Math.sin(wd * t);
    return {
      position: e * (d0 * cos + ((v0 + a * d0) / wd) * sin),
      velocity: e * (v0 * cos - ((a * v0 + w0 * w0 * d0) / wd) * sin),
    };
  }

  // Overdamped: sum of two decaying exponentials
  const c2 = (v0 - r1 * d0) / (r2 - r1);
  const c1 = d0 - c2;
  const e1 = Math.exp(r1 * t);
  const e2 = Math.exp(r2 * t);
  return { position: c1 * e1 + c2 * e2, velocity: r1 * c1 * e1 + r2 * c2 * e2 };
}
