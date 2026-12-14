import { describe, expect, it } from 'vitest';
import { createTestScheduler, describeSetting, presets, spring, toPhysics, type PresetName, type SpringSetting } from './index.js';

/** Sends a Spring from 0 to 100 and records it frame by frame until it is at Rest. */
function run(setting?: SpringSetting) {
  const scheduler = createTestScheduler();
  const s = setting === undefined ? spring(0, undefined, { scheduler }) : spring(0, setting, { scheduler });
  s.setTarget(100);
  const values: number[] = [];
  for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) {
    scheduler.frame();
    values.push(s.value);
  }
  return { values, peak: Math.max(...values), restedAt: scheduler.time, final: s.value };
}

describe('describeSetting', () => {
  it('describes an underdamped spring by its period and how much it overshoots', () => {
    // ω0 = √400 = 20 rad/s, so the period is 2π/20 s; damping ratio 30 / (2·20) = 0.75.
    const { duration, bounce } = describeSetting({ stiffness: 400, damping: 30 });
    expect(duration).toBeCloseTo(0.314159, 6);
    expect(bounce).toBeCloseTo(0.25, 12);
  });

  it('describes a critically damped spring as no bounce', () => {
    expect(describeSetting({ stiffness: 100, damping: 20, mass: 1 }).bounce).toBeCloseTo(0, 12);
  });

  it('describes an overdamped spring with a negative bounce', () => {
    // Damping ratio 2.
    expect(describeSetting({ stiffness: 100, damping: 40 }).bounce).toBeCloseTo(-0.5, 12);
  });

  it('takes mass into account', () => {
    // ω0 = √(800 / 2) = 20 rad/s; damping ratio 60 / (2·√1600) = 0.75.
    const { duration, bounce } = describeSetting({ stiffness: 800, damping: 60, mass: 2 });
    expect(duration).toBeCloseTo(0.314159, 6);
    expect(bounce).toBeCloseTo(0.25, 12);
  });

  it('describes a Preset by its own duration and bounce, and defaults to smooth', () => {
    for (const name of Object.keys(presets) as PresetName[]) {
      expect(describeSetting(name).duration).toBeCloseTo(presets[name].duration, 12);
      expect(describeSetting(name).bounce).toBeCloseTo(presets[name].bounce, 12);
    }
    expect(describeSetting()).toEqual(describeSetting('smooth'));
  });
});

describe('toPhysics', () => {
  it('converts a duration and bounce to physics with mass 1', () => {
    // Period 0.5 s: ω0 = 4π rad/s, k = 16π²; bounce 0 is critically damped, c = 2·ω0 = 8π.
    const { stiffness, damping, mass } = toPhysics({ duration: 0.5, bounce: 0 });
    expect(stiffness).toBeCloseTo(16 * Math.PI ** 2, 9);
    expect(damping).toBeCloseTo(8 * Math.PI, 9);
    expect(mass).toBe(1);
  });

  it('treats a missing bounce as no bounce', () => {
    expect(toPhysics({ duration: 0.5 })).toEqual(toPhysics({ duration: 0.5, bounce: 0 }));
  });

  it('returns raw physics unchanged', () => {
    const physics = { stiffness: 300, damping: 20, mass: 2 };
    expect(toPhysics(physics)).toEqual(physics);
  });
});

describe('spring settings', () => {
  it('accepts a Preset name, a duration and bounce, or raw physics, all moving the same', () => {
    const { duration, bounce } = presets.bouncy;
    const physics = toPhysics('bouncy');
    expect(run('bouncy').values).toEqual(run({ duration, bounce }).values);
    expect(run(physics).values).toEqual(run('bouncy').values);
  });

  it('accepts all three forms when the setting changes mid-flight', () => {
    const midFlight = (next: SpringSetting) => {
      const scheduler = createTestScheduler();
      const s = spring(0, 'snappy', { scheduler });
      s.setTarget(100);
      scheduler.advance(50);
      s.setSetting(next);
      scheduler.advance(200);
      return s.value;
    };
    const { duration, bounce } = presets.bouncy;
    expect(midFlight('bouncy')).toBe(midFlight(toPhysics('bouncy')));
    expect(midFlight({ duration, bounce })).toBe(midFlight('bouncy'));
    expect(midFlight('bouncy')).not.toBe(midFlight('snappy'));
  });

  it('defaults to smooth', () => {
    expect(run().values).toEqual(run('smooth').values);
  });

  it('snappy arrives with no overshoot, quicker than smooth', () => {
    const snappy = run('snappy');
    expect(snappy.peak).toBeLessThanOrEqual(100);
    expect(snappy.restedAt).toBeLessThan(run('smooth').restedAt);
  });

  it('smooth overshoots slightly', () => {
    const { peak } = run('smooth');
    expect(peak).toBeGreaterThan(100);
    expect(peak).toBeLessThan(105);
  });

  it('bouncy overshoots visibly, and more than smooth', () => {
    const { peak } = run('bouncy');
    expect(peak).toBeGreaterThan(110);
    expect(peak).toBeGreaterThan(run('smooth').peak);
  });

  it('gentle is slow and does not overshoot', () => {
    const gentle = run('gentle');
    expect(gentle.peak).toBeLessThanOrEqual(100);
    // At the frame where snappy is 90% of the way there, gentle is still under 70%.
    const snappyNear = run('snappy').values.findIndex((v) => v >= 90);
    expect(gentle.values[snappyNear]).toBeLessThan(70);
    expect(gentle.restedAt).toBeGreaterThan(run('smooth').restedAt);
  });

  it('every Preset comes to Rest exactly at its Target', () => {
    for (const name of Object.keys(presets) as PresetName[]) expect(run(name).final).toBe(100);
  });
});
