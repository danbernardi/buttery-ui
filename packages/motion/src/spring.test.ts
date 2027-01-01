import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  animationFrameScheduler,
  createTestScheduler,
  spring,
  type PhysicsSetting,
  type Scheduler,
  type Spring,
  type SpringSetting,
} from './index.js';

/** Reference: tiny-step RK4 integration of m·x'' = -k·x - c·x' (x = displacement from target). */
function integrate({ stiffness: k, damping: c, mass: m = 1 }: PhysicsSetting, d0: number, v0: number, t: number) {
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

const wobbly: PhysicsSetting = { stiffness: 300, damping: 14, mass: 1 };
const springy: PhysicsSetting = { stiffness: 400, damping: 30, mass: 1 };
const stiff: PhysicsSetting = { stiffness: 700, damping: 55, mass: 1 };

const regimes: [string, PhysicsSetting][] = [
  ['underdamped (several wobbles)', wobbly],
  ['underdamped (one overshoot)', springy],
  ['critically damped', { stiffness: 100, damping: 20, mass: 1 }],
  ['overdamped', stiff],
  ['heavy mass', { stiffness: 200, damping: 10, mass: 3 }],
];

/** Runs frames until nothing is animating (or a generous limit passes). */
function settle(scheduler: ReturnType<typeof createTestScheduler>) {
  for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) scheduler.frame();
}

describe('spring accuracy', () => {
  it.each(regimes)('matches numerical RK4 integration, read through the frame loop: %s', (_, setting) => {
    const scheduler = createTestScheduler({ frameDuration: 4 });
    // Start 1 below a Target of 0, handed a velocity of 4 units/s toward and past it.
    const s = spring(-1, setting, { scheduler });
    s.setTarget(0, { velocity: 4 });
    expect(s.value).toBe(-1);
    expect(s.velocity).toBe(4);
    let elapsed = 0;
    for (const t of [16, 100, 248, 400]) {
      scheduler.advance(t - elapsed);
      elapsed = t;
      const ref = integrate(setting, -1, 4, t / 1000);
      expect(s.value).toBeCloseTo(ref.position, 5);
      expect(s.velocity).toBeCloseTo(ref.velocity, 4);
    }
  });

  it.each(regimes)('settles exactly at its Target and leaves the frame loop: %s', (_, setting) => {
    const scheduler = createTestScheduler();
    const s = spring(0, setting, { scheduler });
    s.setTarget(1);
    scheduler.advance(50);
    expect(s.value).toBeGreaterThan(0);
    settle(scheduler);
    expect(scheduler.pendingFrames).toBe(0);
    expect(scheduler.time).toBeLessThan(5000);
    expect(s.value).toBe(1);
    expect(s.velocity).toBe(0);
  });

  it('gives the same result whatever the frame rate', () => {
    // Set a Target, Retarget 120ms in, read at 400ms; at 30/60/144fps and at irregular frame times.
    const run = (frameTimes: number[]) => {
      const scheduler = createTestScheduler();
      const s = spring(0, wobbly, { scheduler });
      s.setTarget(1);
      let interrupted = false;
      for (const t of frameTimes) {
        if (!interrupted && t >= 120) {
          scheduler.frame(120 - scheduler.time);
          s.setTarget(0);
          interrupted = true;
        }
        scheduler.frame(t - scheduler.time);
      }
      scheduler.frame(400 - scheduler.time);
      return s.value;
    };
    const fps = (hz: number) => Array.from({ length: Math.ceil((400 * hz) / 1000) }, (_, i) => ((i + 1) * 1000) / hz).filter((t) => t < 400);
    const expected = run(fps(60));
    expect(run(fps(30))).toBeCloseTo(expected, 10);
    expect(run(fps(144))).toBeCloseTo(expected, 10);
    expect(run([7, 31, 33, 90, 121, 180, 260, 399])).toBeCloseTo(expected, 10);
  });
});

describe('spring', () => {
  it('starts at Rest at its initial value without asking for frames', () => {
    const scheduler = createTestScheduler();
    const s = spring(5, wobbly, { scheduler });
    expect(s.value).toBe(5);
    expect(s.velocity).toBe(0);
    expect(s.target).toBe(5);
    s.setTarget(5);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('continues from its current position and velocity when Retargeted mid-flight', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(1);
    scheduler.advance(120);
    const before = { value: s.value, velocity: s.velocity };
    expect(before.velocity).toBeGreaterThan(0);

    s.setTarget(0);
    expect(s.target).toBe(0);
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(before.velocity);

    // One frame later it has barely moved, and momentum still carries it toward the old Target.
    scheduler.frame();
    expect(s.value).toBeGreaterThan(before.value);
    expect(s.value - before.value).toBeLessThan(before.velocity * (1 / 60) * 1.01);
    settle(scheduler);
    expect(s.value).toBe(0);
  });

  it('starts from a handed-off velocity when one is given (Velocity handoff)', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, springy, { scheduler });
    s.setTarget(0, { velocity: 10 });
    expect(s.velocity).toBe(10);
    scheduler.frame();
    expect(s.value).toBeGreaterThan(0);
    settle(scheduler);
    expect(s.value).toBe(0);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('replaces the current velocity with a handed-off one mid-flight', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, springy, { scheduler });
    s.setTarget(100);
    scheduler.advance(50);
    const position = s.value;
    s.setTarget(100, { velocity: -500 });
    expect(s.value).toBe(position);
    expect(s.velocity).toBe(-500);
    scheduler.frame();
    expect(s.value).toBeLessThan(position);
  });

  it('Jumps instantly with zero velocity, and leaves the frame loop', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, springy, { scheduler });
    s.setTarget(1);
    scheduler.advance(50);
    s.jump(5);
    expect(s.value).toBe(5);
    expect(s.velocity).toBe(0);
    expect(s.target).toBe(5);
    scheduler.frame();
    expect(s.value).toBe(5);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it.each(regimes)('moves with the new setting from the moment it changes mid-flight: %s', (_, setting) => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'gentle', { scheduler });
    const unchanged = spring(0, 'gentle', { scheduler });
    s.setTarget(100);
    unchanged.setTarget(100);
    scheduler.advance(50);
    s.setSetting(setting);
    // From here it moves as a Spring with the new setting, started where this one is now.
    const reference = spring(s.value, setting, { scheduler });
    reference.setTarget(100, { velocity: s.velocity });
    for (let i = 0; i < 10; i++) {
      scheduler.frame();
      expect(s.value).toBeCloseTo(reference.value, 9);
      expect(s.velocity).toBeCloseTo(reference.velocity, 9);
    }
    expect(s.value).not.toBeCloseTo(unchanged.value, 3);
  });

  it('moves again from a Jump when given a new Target', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, springy, { scheduler });
    s.jump(5);
    s.setTarget(6);
    expect(s.value).toBe(5);
    scheduler.frame();
    expect(s.value).toBeGreaterThan(5);
  });
});

describe('frame loop', () => {
  it('drives every moving spring from one shared frame request', () => {
    const scheduler = createTestScheduler();
    const springs = Array.from({ length: 10 }, (_, i) => spring(0, i % 2 ? wobbly : stiff, { scheduler }));
    springs.forEach((s, i) => s.setTarget(i + 1));
    expect(scheduler.pendingFrames).toBe(1);
    scheduler.advance(100);
    expect(scheduler.pendingFrames).toBe(1);
    settle(scheduler);
    springs.forEach((s, i) => expect(s.value).toBe(i + 1));
  });

  it('stops asking for frames for Springs at Rest, while others keep moving', () => {
    const scheduler = createTestScheduler();
    const fast = spring(0, stiff, { scheduler });
    const slow = spring(0, { stiffness: 20, damping: 2 }, { scheduler });
    fast.setTarget(1);
    slow.setTarget(1);
    scheduler.advance(1000);
    expect(fast.value).toBe(1);
    expect(fast.velocity).toBe(0);
    expect(slow.velocity).not.toBe(0);
    expect(scheduler.pendingFrames).toBe(1);
    settle(scheduler);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('gives every reading between two frames the same time, even as the clock moves on', () => {
    // A clock that ticks on every read, like a real one, with frames run by hand.
    let clock = 0;
    let pending: ((time: number) => void)[] = [];
    const scheduler: Scheduler = {
      now: () => (clock += 0.5),
      requestFrame: (callback) => void pending.push(callback),
    };
    const frame = (time: number) => {
      clock = time;
      const callbacks = pending;
      pending = [];
      callbacks.forEach((callback) => callback(time));
    };

    const a = spring(0, wobbly, { scheduler });
    const b = spring(0, wobbly, { scheduler });
    a.setTarget(1);
    b.setTarget(1);
    frame(50);
    const first = a.value;
    expect(b.value).toBe(first);
    expect(a.value).toBe(first);
    expect(b.velocity).toBe(a.velocity);
    frame(66);
    expect(a.value).not.toBe(first);
    expect(b.value).toBe(a.value);
  });

  /** A scheduler whose clock is set by hand, with frames run at any timestamp, like a browser's. */
  function manualScheduler() {
    let pending: ((time: number) => void)[] = [];
    const scheduler = {
      clock: 0,
      now: () => scheduler.clock,
      requestFrame: (callback: (time: number) => void) => void pending.push(callback),
      frame(time: number) {
        const callbacks = pending;
        pending = [];
        callbacks.forEach((callback) => callback(time));
      },
    };
    return scheduler;
  }

  it('starts a Target set between frames from the last frame drawn, losing no motion', () => {
    // An input handler runs 8ms after the last frame; the next frame comes at 116.
    const scheduler = manualScheduler();
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(1);
    scheduler.frame(0);
    scheduler.frame(100);
    const drawn = s.value;
    scheduler.clock = 108;
    s.setTarget(-1);
    expect(s.value).toBeCloseTo(drawn, 12);
    scheduler.frame(116);

    // The same Retarget, on a spring that never saw the input's clock reading: it was
    // Retargeted at the 100ms frame, and the next frame advances it the full 16ms.
    const reference = createTestScheduler({ frameDuration: 100 });
    const r = spring(0, wobbly, { scheduler: reference });
    r.setTarget(1);
    reference.frame();
    r.setTarget(-1);
    reference.frame(16);
    expect(s.value).toBeCloseTo(r.value, 12);
    expect(s.value).not.toBe(drawn);
  });

  it('never runs time backwards when a frame timestamp lags the clock read by an input handler', () => {
    // From Rest, an input handler at 108 sets a Target; the browser then runs a frame whose
    // timestamp (its vsync, 104) is earlier than that reading.
    const scheduler = manualScheduler();
    const a = spring(0, wobbly, { scheduler });
    scheduler.clock = 108;
    a.setTarget(1);
    scheduler.frame(104);
    // Nothing moves before the moment the Target was set, and nothing jumps backwards.
    expect(a.value).toBe(0);
    expect(a.velocity).toBe(0);
    scheduler.frame(120);
    // From then on the motion is exactly as long as the time since the Target was set.
    const reference = createTestScheduler();
    const r = spring(0, wobbly, { scheduler: reference });
    r.setTarget(1);
    reference.frame(12);
    expect(a.value).toBeCloseTo(r.value, 12);
  });

  it('keeps springs on different schedulers apart', () => {
    const one = createTestScheduler();
    const two = createTestScheduler();
    const a = spring(0, wobbly, { scheduler: one });
    const b = spring(0, wobbly, { scheduler: two });
    a.setTarget(1);
    b.setTarget(1);
    one.advance(100);
    expect(a.value).toBeGreaterThan(0);
    expect(b.value).toBe(0);
  });
});

describe('default scheduler', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses the browser animation frame and clock, only once something moves', () => {
    const requestAnimationFrame = vi.fn();
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame);
    vi.stubGlobal('performance', { now: () => 1000 });

    const s = spring(0, wobbly);
    expect(s.value).toBe(0);
    expect(requestAnimationFrame).not.toHaveBeenCalled();

    s.setTarget(1);
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
    const tick = requestAnimationFrame.mock.calls[0][0] as (time: number) => void;
    tick(1100);
    expect(s.value).toBeGreaterThan(0);
    expect(requestAnimationFrame).toHaveBeenCalledTimes(2);
  });

  it('is the default and needs no browser globals to be imported', () => {
    // This suite runs in plain Node: there is no requestAnimationFrame here at all.
    expect('requestAnimationFrame' in globalThis).toBe(false);
    expect(animationFrameScheduler).toBeDefined();
  });
});

describe('the same setting across many Interruptions', () => {
  // `{ duration: 0.5, bounce: 0 }` and the `snappy` Preset (`{ duration: 0.3, bounce: 0 }`) as raw
  // physics: stiffness (2π/duration)², damping 2·(2π/duration).
  const halfSecond: PhysicsSetting = { stiffness: 157.91367041742973, damping: 25.132741228718345, mass: 1 };
  const snappy: PhysicsSetting = { stiffness: 438.6490844928604, damping: 41.88790204786391, mass: 1 };

  /**
   * An interrupt storm: Retargets the Spring every frame for 30 frames, calling `between` before
   * each Retarget, and returns every value it drew.
   */
  const storm = (setting: SpringSetting, between: (s: Spring, i: number) => void = () => {}) => {
    const scheduler = createTestScheduler();
    const s = spring(0, setting, { scheduler });
    const values: number[] = [];
    for (let i = 0; i < 30; i++) {
      between(s, i);
      s.setTarget(i % 2 ? -100 : 100);
      scheduler.frame();
      values.push(s.value);
    }
    return values;
  };

  it('moves a { duration, bounce } setting as its physics on every Retarget', () => {
    expect(storm({ duration: 0.5, bounce: 0 })).toEqual(storm(halfSecond));
  });

  it('moves a Preset as its physics on every Retarget', () => {
    expect(storm('snappy')).toEqual(storm(snappy));
  });

  it('moves a stiffness/damping setting as given on every Retarget', () => {
    const values = storm({ stiffness: 300, damping: 14 });
    expect(values).toEqual(storm({ stiffness: 300, damping: 14, mass: 1 }));
    // Underdamped: it overshoots its first Target before the second Retarget.
    expect(values[0]).toBeGreaterThan(0);
  });

  it('moves the same when given the same setting object again', () => {
    const setting = { duration: 0.5, bounce: 0 };
    expect(storm(setting, (s) => s.setSetting(setting))).toEqual(storm(halfSecond));
  });

  it('moves the same when given an equal setting as a new object', () => {
    expect(storm({ duration: 0.5, bounce: 0 }, (s) => s.setSetting({ duration: 0.5, bounce: 0 }))).toEqual(storm(halfSecond));
  });

  it('follows each new setting when switched between kinds mid-storm', () => {
    // Every frame switches between a { duration, bounce } setting, a Preset and raw physics.
    const settings: SpringSetting[] = [{ duration: 0.5, bounce: 0 }, 'snappy', wobbly];
    const asPhysics = [halfSecond, snappy, wobbly];
    const switched = storm(settings[0], (s, i) => s.setSetting(settings[i % 3]));
    expect(switched).toEqual(storm(halfSecond, (s, i) => s.setSetting(asPhysics[i % 3])));
    // Each switch takes effect: it moves differently from staying on the first setting.
    expect(switched).not.toEqual(storm(halfSecond));
  });
});
