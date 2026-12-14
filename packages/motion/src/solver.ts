/**
 * Closed-form damped harmonic oscillator (internal).
 *
 * We solve m·x'' = -k·(x - target) - c·x' analytically instead of stepping it,
 * so the position at time t is exact no matter how often (or how unevenly)
 * frames arrive. A Retarget samples the current position + velocity and
 * restarts the analytic curve from there, so momentum carries through.
 */

/** Raw spring physics. */
export interface PhysicsSetting {
  /** Spring constant k: how hard the spring pulls toward its Target. */
  stiffness: number;
  /** Damping coefficient c: how quickly motion is slowed down. */
  damping: number;
  /** Mass m of the moving value. Defaults to 1. */
  mass?: number;
}

/** Where a moving value is, and how fast it is going (units per second). */
export interface Motion {
  position: number;
  velocity: number;
}

/**
 * Solve the spring for displacement d0 (= from - target) and initial velocity v0
 * after t seconds. Returns the displacement from the Target as `position`.
 */
export function solveSpring(
  { stiffness: k, damping: c, mass: m = 1 }: PhysicsSetting,
  d0: number,
  v0: number,
  t: number,
): Motion {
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
