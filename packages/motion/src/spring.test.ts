import { describe, expect, it } from 'vitest';
import { createSpring, type SpringConfig } from './index.js';

/** Reference: tiny-step RK4 integration of m·x'' = -k·x - c·x' (x = displacement from target). */
function integrate({ stiffness: k, damping: c, mass: m = 1 }: SpringConfig, d0: number, v0: number, t: number) {
  const accel = (x: number, v: number) => (-k * x - c * v) / m;
  const h = 1e-5;
  let x = d0;
  let v = v0;
  for (let s = 0; s < Math.round(t / h); s++) {
    const k1x = v, k1v = accel(x, v);
    const k2x = v + (h / 2) * k1v, k2v = accel(x + (h / 2) * k1x, v + (h / 2) * k1v);
    const k3x = v + (h / 2) * k2v, k3v = accel(x + (h / 2) * k2x, v + (h / 2) * k2v);
    const k4x = v + h * k3v, k4v = accel(x + h * k3x, v + h * k3v);
    x += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
  }
  return { position: x, velocity: v };
}

const wobbly: SpringConfig = { stiffness: 300, damping: 14, mass: 1 };
const springy: SpringConfig = { stiffness: 400, damping: 30, mass: 1 };
const stiff: SpringConfig = { stiffness: 700, damping: 55, mass: 1 };
const heavy: SpringConfig = { stiffness: 120, damping: 22, mass: 1 };

const regimes: [string, SpringConfig][] = [
  ['underdamped (several wobbles)', wobbly],
  ['underdamped (one overshoot)', springy],
  ['critically damped', { stiffness: 100, damping: 20, mass: 1 }],
  ['overdamped', stiff],
  ['heavy mass', { stiffness: 200, damping: 10, mass: 3 }],
];

describe('spring accuracy', () => {
  it.each(regimes)('matches numerical RK4 integration: %s', (_, config) => {
    // Start 1 below a target of 0, moving at 4 units/s toward and past it.
    const spring = createSpring(-1, config);
    spring.setTarget(0, 0, 4);
    for (const t of [0.016, 0.1, 0.25, 0.6]) {
      const exact = spring.sample(t * 1000);
      const ref = integrate(config, -1, 4, t);
      expect(exact.position).toBeCloseTo(ref.position, 5);
      expect(exact.velocity).toBeCloseTo(ref.velocity, 4);
    }
  });

  it.each(regimes)('starts at the initial state: %s', (_, config) => {
    const spring = createSpring(-1, config);
    spring.setTarget(0, 0, 3);
    const s = spring.sample(0);
    expect(s.position).toBeCloseTo(-1, 10);
    expect(s.velocity).toBeCloseTo(3, 10);
  });
});

describe('createSpring', () => {
  it.each(regimes)('settles at the target: %s', (_, config) => {
    const spring = createSpring(0, config);
    spring.setTarget(1, 0);
    expect(spring.isAtRest(0)).toBe(false);
    expect(spring.isAtRest(5000)).toBe(true);
    expect(spring.sample(5000).position).toBeCloseTo(1, 3);
  });

  it('keeps position and velocity continuous when retargeted mid-flight', () => {
    const spring = createSpring(0, wobbly);
    spring.setTarget(1, 0);
    const before = spring.sample(120);
    spring.setTarget(0, 120);
    const after = spring.sample(120);
    expect(after.position).toBeCloseTo(before.position, 10);
    expect(after.velocity).toBeCloseTo(before.velocity, 10);
    // Still heading toward the old target right after the interrupt: momentum carries.
    expect(spring.sample(125).position).toBeGreaterThan(before.position);
  });

  it('gives the same result whatever the frame rate', () => {
    // Simulate a toggle + interrupt at 120ms, sampled at 30/60/144fps and at irregular times.
    const run = (frames: number[]) => {
      const spring = createSpring(0, wobbly);
      spring.setTarget(1, 0);
      let interrupted = false;
      for (const t of frames) {
        if (!interrupted && t >= 120) {
          spring.setTarget(0, 120);
          interrupted = true;
        }
        spring.sample(t);
      }
      return spring.sample(400).position;
    };
    const fps = (hz: number) => Array.from({ length: Math.ceil((400 * hz) / 1000) }, (_, i) => (i * 1000) / hz);
    const jittery = [0, 7, 31, 33, 90, 121, 180, 260, 399];
    const expected = run(fps(60));
    expect(run(fps(30))).toBeCloseTo(expected, 10);
    expect(run(fps(144))).toBeCloseTo(expected, 10);
    expect(run(jittery)).toBeCloseTo(expected, 10);
  });

  it('can be seeded with an initial velocity (e.g. a pointer release)', () => {
    const spring = createSpring(0, springy);
    spring.setTarget(0, 0, 10);
    expect(spring.sample(0).velocity).toBe(10);
    expect(spring.sample(30).position).toBeGreaterThan(0);
    expect(spring.isAtRest(5000)).toBe(true);
  });

  it('can change config mid-flight without a jump', () => {
    const spring = createSpring(0, heavy);
    spring.setTarget(1, 0);
    const before = spring.sample(100);
    spring.setConfig(stiff, 100);
    const after = spring.sample(100);
    expect(after.position).toBeCloseTo(before.position, 10);
    expect(after.velocity).toBeCloseTo(before.velocity, 10);
  });

  it('jump moves straight to a value and rests', () => {
    const spring = createSpring(0, springy);
    spring.setTarget(1, 0);
    spring.jump(5, 50);
    expect(spring.sample(50).position).toBe(5);
    expect(spring.isAtRest(50)).toBe(true);
  });
});
