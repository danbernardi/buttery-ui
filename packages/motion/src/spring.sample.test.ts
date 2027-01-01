import { describe, expect, it } from 'vitest';
import { createTestScheduler, spring, timeControl, type PhysicsSetting } from './index.js';

// A Spring's Sample (its value and velocity at one instant) is read many times a frame: by its
// own frame job, by draw() and by every Derived value. These tests pin down that reading it
// any number of times gives what one read gave, and that nothing done to the Spring in the
// same frame is hidden behind an earlier read.

const wobbly: PhysicsSetting = { stiffness: 300, damping: 14, mass: 1 };
const springy: PhysicsSetting = { stiffness: 400, damping: 30, mass: 1 };

/** The Sample of a Spring from 0 to 100 on `wobbly` after `ms`, read once. */
function readOnce(ms: number) {
  const scheduler = createTestScheduler();
  const s = spring(0, wobbly, { scheduler });
  s.setTarget(100);
  scheduler.advance(ms);
  return { value: s.value, velocity: s.velocity };
}

/** A Spring from 0 to 100 on `wobbly`, mid-flight after 100 ms, already read this frame. */
function readMidFlight() {
  const scheduler = createTestScheduler();
  const s = spring(0, wobbly, { scheduler });
  s.setTarget(100);
  scheduler.advance(100);
  const before = { value: s.value, velocity: s.velocity };
  expect(before.velocity).not.toBe(0);
  return { scheduler, s, before };
}

describe('Sample within one frame', () => {
  it('reads the same value and velocity however many times it is read', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.advance(100);
    const expected = readOnce(100);
    for (let i = 0; i < 5; i++) {
      expect(s.value).toBe(expected.value);
      expect(s.velocity).toBe(expected.velocity);
    }
  });

  it('reads a fresh Sample on the next frame', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.advance(100);
    const first = s.value;
    scheduler.frame();
    expect(s.value).not.toBe(first);
    expect(s.value).toBe(readOnce(100 + 1000 / 60).value);
  });

  it('reads a fresh Sample on every step of time', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.advance(100);
    const time = timeControl(scheduler);
    const seen = [s.value];
    for (let i = 0; i < 3; i++) {
      time.step();
      seen.push(s.value);
      expect(s.value).toBe(seen.at(-1));
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('reads exactly the Target with zero velocity in the frame it comes to Rest', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, springy, { scheduler });
    const seen: number[] = [];
    s.on('rest', () => seen.push(s.value, s.velocity));
    s.setTarget(100);
    for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) {
      // Read every frame, as a draw() would, before the Spring's own frame job settles it.
      void s.value;
      scheduler.frame();
    }
    expect(seen).toEqual([100, 0]);
    expect(s.value).toBe(100);
    expect(s.velocity).toBe(0);
  });
});

describe('Interruptions after a read in the same frame', () => {
  it('a Retarget with a handed-off velocity reads that velocity at once', () => {
    const { s, before } = readMidFlight();
    s.setTarget(0, { velocity: -500 });
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(-500);
  });

  it('a Coast with a given velocity reads that velocity at once', () => {
    const { s, before } = readMidFlight();
    s.coast({ velocity: 321 });
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(321);
  });

  it('a Coast that starts beyond a bound reads its start at once and springs back', () => {
    const { scheduler, s, before } = readMidFlight();
    s.coast({ velocity: 50, bounds: { max: 10 } });
    expect(s.target).toBe(10);
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(50);
    scheduler.frame();
    expect(s.value).toBeLessThan(before.value);
  });

  it('a Jump reads the new value with zero velocity at once', () => {
    const { s } = readMidFlight();
    s.jump(-7);
    expect(s.value).toBe(-7);
    expect(s.velocity).toBe(0);
  });

  it('a Shift moves the value read at once, keeping velocity', () => {
    const { s, before } = readMidFlight();
    s.shift(25);
    expect(s.value).toBeCloseTo(before.value + 25, 9);
    expect(s.velocity).toBeCloseTo(before.velocity, 9);
  });

  it('a Shift at Rest moves the value read at once', () => {
    const scheduler = createTestScheduler();
    const s = spring(3, wobbly, { scheduler });
    expect(s.value).toBe(3);
    s.shift(4);
    expect(s.value).toBe(7);
    expect(s.velocity).toBe(0);
  });

  it('a settings change keeps the value and velocity read, then moves under the new setting', () => {
    const { scheduler, s, before } = readMidFlight();
    s.setSetting(springy);
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(before.velocity);

    // A twin that only ever reads once, given the same setting at the same moment.
    const twinScheduler = createTestScheduler();
    const twin = spring(0, wobbly, { scheduler: twinScheduler });
    twin.setTarget(100);
    twinScheduler.advance(100);
    twin.setSetting(springy);
    scheduler.frame();
    twinScheduler.frame();
    expect(s.value).toBe(twin.value);
    expect(s.velocity).toBe(twin.velocity);
  });

  it('several Interruptions at the same timestamp each start from where the last one left it', () => {
    const { scheduler, s, before } = readMidFlight();
    s.setTarget(50, { velocity: 200 });
    expect(s.velocity).toBe(200);
    s.shift(10);
    expect(s.value).toBeCloseTo(before.value + 10, 9);
    expect(s.velocity).toBeCloseTo(200, 9);
    s.setTarget(-50);
    expect(s.value).toBeCloseTo(before.value + 10, 9);
    expect(s.velocity).toBeCloseTo(200, 9);
    s.coast({ velocity: -80 });
    expect(s.velocity).toBe(-80);
    s.jump(1);
    expect(s.value).toBe(1);
    expect(s.velocity).toBe(0);
    s.setTarget(2);
    expect(s.value).toBe(1);
    expect(s.velocity).toBe(0);
    scheduler.frame();
    expect(s.value).toBeGreaterThan(1);
  });
});

describe('a Coast crossing its bound, read twice in a frame', () => {
  /** A Spring Coasting from 0 at 1000/s toward a bound at 50, after `ms`. */
  function coasting(ms: number) {
    const scheduler = createTestScheduler();
    const s = spring(0, springy, { scheduler });
    s.coast({ velocity: 1000, bounds: { max: 50 } });
    scheduler.advance(ms);
    return s;
  }

  it('reads what a single read gives, before and after the crossing', () => {
    for (const ms of [50, 100, 200, 400]) {
      const once = coasting(ms);
      const expected = { value: once.value, velocity: once.velocity };
      const twice = coasting(ms);
      expect(twice.value).toBe(expected.value);
      expect(twice.velocity).toBe(expected.velocity);
      expect(twice.value).toBe(expected.value);
      expect(twice.velocity).toBe(expected.velocity);
      expect(twice.target).toBe(50);
    }
  });
});
