import { describe, expect, it } from 'vitest';
import { createTestScheduler, spring, timeControl, type PhysicsSetting } from './index.js';

const wobbly: PhysicsSetting = { stiffness: 300, damping: 14 };

/** A Spring heading from 0 to 100 on its own test scheduler at normal speed, read after `ms`. */
function reference(ms: number) {
  const scheduler = createTestScheduler();
  const s = spring(0, wobbly, { scheduler });
  s.setTarget(100);
  scheduler.advance(ms);
  return { value: s.value, velocity: s.velocity };
}

describe('Time scale', () => {
  it('slows down every Spring of the scheduler', () => {
    const scheduler = createTestScheduler();
    timeControl(scheduler).timeScale = 0.5;
    const a = spring(0, wobbly, { scheduler });
    const b = spring(0, wobbly, { scheduler });
    a.setTarget(100);
    b.setTarget(100);
    scheduler.advance(200);
    const expected = reference(100);
    expect(a.value).toBeCloseTo(expected.value, 9);
    expect(b.value).toBeCloseTo(expected.value, 9);
  });

  it('keeps position and velocity continuous when changed mid-flight', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.advance(100);
    const before = { value: s.value, velocity: s.velocity };

    timeControl(scheduler).timeScale = 0.25;
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(before.velocity);

    // 400ms of real time at a quarter speed is 100ms of engine time: 200ms in all.
    scheduler.advance(400);
    const expected = reference(200);
    expect(s.value).toBeCloseTo(expected.value, 9);
    expect(s.velocity).toBeCloseTo(expected.velocity, 9);
  });

  it('speeds motion up above 1', () => {
    const scheduler = createTestScheduler();
    timeControl(scheduler).timeScale = 2;
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.advance(100);
    expect(s.value).toBeCloseTo(reference(200).value, 9);
    expect(timeControl(scheduler).timeScale).toBe(2);
  });

  it('applies only to its own scheduler', () => {
    const slow = createTestScheduler();
    const normal = createTestScheduler();
    timeControl(slow).timeScale = 0.5;
    const s = spring(0, wobbly, { scheduler: normal });
    s.setTarget(100);
    normal.advance(100);
    expect(s.value).toBeCloseTo(reference(100).value, 9);
    expect(timeControl(normal).timeScale).toBe(1);
  });
});
