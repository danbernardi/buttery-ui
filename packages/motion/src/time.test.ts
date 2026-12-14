import { describe, expect, it } from 'vitest';
import { createTestScheduler, draw, spring, timeControl, type PhysicsSetting } from './index.js';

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

describe('pause', () => {
  it('freezes every Spring, and resume continues from where it was', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.advance(100);
    const before = { value: s.value, velocity: s.velocity };

    time.pause();
    expect(time.paused).toBe(true);
    scheduler.advance(1000);
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(before.velocity);
    // A paused engine asks for no frames.
    expect(scheduler.pendingFrames).toBe(0);

    time.resume();
    expect(time.paused).toBe(false);
    scheduler.advance(100);
    expect(s.value).toBeCloseTo(reference(200).value, 9);
  });

  it('holds a Target set while paused until resume', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    time.pause();
    s.setTarget(100);
    scheduler.advance(500);
    expect(s.value).toBe(0);
    expect(scheduler.pendingFrames).toBe(0);

    time.resume();
    scheduler.advance(100);
    expect(s.value).toBeCloseTo(reference(100).value, 9);
  });

  it('asks for no frames on resume when nothing is moving', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    spring(0, wobbly, { scheduler }).setTarget(0);
    time.pause();
    time.resume();
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('does nothing when already in the state asked for', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    time.resume();
    scheduler.advance(50);
    time.pause();
    time.pause();
    scheduler.advance(500);
    time.resume();
    scheduler.advance(50);
    expect(s.value).toBeCloseTo(reference(100).value, 9);
  });
});

describe('step', () => {
  const frame = 1000 / 60;

  it('advances exactly one frame while paused', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.advance(100);
    time.pause();

    time.step();
    expect(s.value).toBeCloseTo(reference(100 + frame).value, 9);
    time.step();
    expect(s.value).toBeCloseTo(reference(100 + 2 * frame).value, 9);
    expect(s.velocity).toBeCloseTo(reference(100 + 2 * frame).velocity, 9);

    // Stepping leaves the engine paused.
    expect(time.paused).toBe(true);
    scheduler.advance(1000);
    expect(s.value).toBeCloseTo(reference(100 + 2 * frame).value, 9);
  });

  it('pauses a running engine first', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    time.step();
    expect(time.paused).toBe(true);
    expect(s.value).toBeCloseTo(reference(frame).value, 9);
    scheduler.advance(1000);
    expect(s.value).toBeCloseTo(reference(frame).value, 9);
  });

  it('steps a frame of engine time at the current Time scale', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    time.timeScale = 0.5;
    const s = spring(0, wobbly, { scheduler });
    time.pause();
    s.setTarget(100);
    time.step();
    expect(s.value).toBeCloseTo(reference(frame / 2).value, 9);
  });

  it('steps by a given duration in milliseconds', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    time.pause();
    s.setTarget(100);
    time.step(100);
    expect(s.value).toBeCloseTo(reference(100).value, 9);
  });

  it('lets a Spring that reaches Rest leave the frame loop', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    time.pause();
    s.setTarget(100);
    time.step(10_000);
    expect(s.value).toBe(100);
    time.resume();
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('runs a full frame: Springs emit change and settle their promises', async () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    const changes: number[] = [];
    s.on('change', ({ value }) => changes.push(value));
    time.pause();
    const done = s.setTarget(100);
    time.step();
    expect(changes).toEqual([s.value]);
    time.step(10_000);
    await expect(done).resolves.toEqual({ finished: true });
  });

  it('runs each frame once after stepping and resuming mid-flight', () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const s = spring(0, wobbly, { scheduler });
    s.setTarget(100);
    scheduler.frame();
    // A frame is already on its way when the engine is stepped and resumed.
    time.step();
    time.resume();
    let changes = 0;
    s.on('change', () => changes++);
    const writes: string[] = [];
    draw({ style: { setProperty: (_name, value) => writes.push(value) } }, { s }, ({ s }) => ({ left: s.value }));
    writes.length = 0;

    for (let i = 1; i <= 3; i++) {
      scheduler.frame();
      expect(changes).toBe(i);
      expect(writes).toHaveLength(i);
      expect(scheduler.pendingFrames).toBe(1);
    }
  });
});
