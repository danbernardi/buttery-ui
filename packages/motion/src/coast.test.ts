import { afterEach, describe, expect, it } from 'vitest';
import { createTestScheduler, group, projection, setReducedMotion, spring, type Spring } from './index.js';

afterEach(() => setReducedMotion('system'));

type TestScheduler = ReturnType<typeof createTestScheduler>;

/** Runs frames until nothing is animating. */
function settle(scheduler: TestScheduler) {
  for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) scheduler.frame();
}

/** Records every event of `s`, in order. */
function record(s: Spring) {
  const log: string[] = [];
  s.on('start', () => log.push('start'));
  s.on('rest', () => log.push('rest'));
  s.on('retarget', ({ previousTarget, target }) => log.push(`retarget:${previousTarget}->${target}`));
  return log;
}

/** Tracks a promise's outcome without awaiting it, so frames can run in between. */
function track<T>(promise: Promise<T>) {
  const state: { result?: T } = {};
  promise.then((result) => (state.result = result));
  return state;
}

/** Lets pending promise callbacks run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('coast', () => {
  it('glides to Rest exactly at its Projection, which target reads throughout', () => {
    const scheduler = createTestScheduler();
    const s = spring(100, 'smooth', { scheduler });
    s.coast({ velocity: 1000 });
    // 1000 / (1000 · -ln 0.998) ≈ 499.4997 past where it started.
    expect(s.target).toBeCloseTo(599.4997, 3);
    scheduler.frame();
    expect(s.target).toBe(projection(100, 1000));
    settle(scheduler);
    expect(s.value).toBe(projection(100, 1000));
    expect(s.velocity).toBe(0);
  });

  it('glides with no spring force: velocity decays at the steady rate, never reversing', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'bouncy', { scheduler });
    s.coast({ velocity: 1000, deceleration: 'firm' });
    scheduler.advance(100);
    // v · e^(-rate · t), with rate = 1000 · -ln 0.99 per second: 0.99 kept every millisecond.
    expect(s.velocity).toBeCloseTo(1000 * 0.99 ** 100, 6);
    let last = s.value;
    for (let i = 0; i < 200 && scheduler.pendingFrames > 0; i++) {
      scheduler.frame();
      expect(s.value).toBeGreaterThanOrEqual(last);
      last = s.value;
    }
  });

  it('defaults to the current velocity, and stays at Rest with none', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    const still = track(s.coast());
    await flush();
    expect(still.result).toEqual({ finished: true });
    expect(scheduler.pendingFrames).toBe(0);

    s.setTarget(100);
    scheduler.advance(50);
    const { value, velocity } = s;
    s.coast({ deceleration: 0.99 });
    expect(s.value).toBeCloseTo(value, 9);
    expect(s.velocity).toBeCloseTo(velocity, 9);
    expect(s.target).toBeCloseTo(projection(value, velocity, 'firm'), 9);
  });

  it('fires start, then rest, and resolves { finished: true } after it', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    const log = record(s);
    const done = track(s.coast({ velocity: -500 }));
    expect(log).toEqual(['start']);
    settle(scheduler);
    expect(log).toEqual(['start', 'rest']);
    await flush();
    expect(done.result).toEqual({ finished: true });
  });

  it('retargets to the Projection when it interrupts a moving Spring, which resolves false', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    const log = record(s);
    const move = track(s.setTarget(100));
    scheduler.advance(50);
    const done = track(s.coast({ velocity: 0 }));
    expect(log).toEqual(['start', `retarget:100->${s.target}`]);
    settle(scheduler);
    await flush();
    expect(move.result).toEqual({ finished: false });
    expect(done.result).toEqual({ finished: true });
  });

  it('is interrupted by a Retarget, which keeps its velocity, and by a Jump', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    const first = track(s.coast({ velocity: 1000 }));
    scheduler.advance(100);
    const { value, velocity } = s;
    s.setTarget(0);
    expect(s.value).toBe(value);
    expect(s.velocity).toBe(velocity);
    await flush();
    expect(first.result).toEqual({ finished: false });

    const second = track(s.coast({ velocity: 1000 }));
    s.jump(5);
    await flush();
    expect(second.result).toEqual({ finished: false });
    expect(s.value).toBe(5);
    expect(scheduler.pendingFrames).toBeLessThanOrEqual(1);
    scheduler.frame();
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('moves its glide and its stopping point together on a Shift', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    s.coast({ velocity: 1000 });
    scheduler.advance(100);
    const { value, velocity, target } = s;
    s.shift(30);
    expect(s.value).toBeCloseTo(value + 30, 9);
    expect(s.velocity).toBe(velocity);
    expect(s.target).toBe(target + 30);
    settle(scheduler);
    expect(s.value).toBe(target + 30);
  });

  it('keeps gliding on a setSetting, as it has no spring force to change', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    s.coast({ velocity: 1000 });
    scheduler.advance(100);
    s.setSetting('bouncy');
    scheduler.advance(100);
    expect(s.velocity).toBeCloseTo(1000 * 0.998 ** 200, 6);
  });
});

describe('coast with bounds', () => {
  it('becomes a spring move toward the bound at the exact crossing time, with continuous velocity', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    s.coast({ velocity: 1000, deceleration: 'firm', bounds: { max: 50 } });
    // Without the bound it would glide to ≈ 99.4992; it reaches 50 when 1000 · (1 - 0.99^t) / rate = 50.
    const rate = -1000 * Math.log(0.99);
    const crossing = -Math.log(1 - (50 * rate) / 1000) / rate;
    // `target` reads where it will stop: the Projection, clamped to the bounds.
    expect(s.target).toBe(50);
    scheduler.frame(crossing * 1000 - 1e-6);
    expect(s.value).toBeLessThan(50);
    expect(s.target).toBe(50);
    scheduler.frame(2e-6);
    expect(s.value).toBeCloseTo(50, 6);
    expect(s.velocity).toBeCloseTo(1000 - 50 * rate, 3);
    expect(s.target).toBe(50);
    // It overshoots past the bound and springs back to it.
    scheduler.advance(50);
    expect(s.value).toBeGreaterThan(50);
    settle(scheduler);
    expect(s.value).toBe(50);
  });

  it('springs back with the setting it had at the crossing, set mid-glide', () => {
    const scheduler = createTestScheduler();
    const a = spring(0, 'smooth', { scheduler });
    const b = spring(0, 'smooth', { scheduler });
    for (const s of [a, b]) s.coast({ velocity: -1000, bounds: { min: -100, max: 0 } });
    b.setSetting('bouncy');
    scheduler.advance(500);
    expect(b.value).not.toBeCloseTo(a.value, 3);
    settle(scheduler);
    expect(a.value).toBe(-100);
    expect(b.value).toBe(-100);
  });

  it('springs back to a bound it starts beyond, at once', () => {
    const scheduler = createTestScheduler();
    const s = spring(120, 'smooth', { scheduler });
    s.coast({ velocity: 0, bounds: { min: 0, max: 100 } });
    expect(s.target).toBe(100);
    expect(s.value).toBe(120);
    settle(scheduler);
    expect(s.value).toBe(100);
  });

  it('glides to its Projection when that is within bounds', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    s.coast({ velocity: 100, bounds: { min: -1000, max: 1000 } });
    settle(scheduler);
    expect(s.value).toBe(projection(0, 100));
  });

  it('rests at the bound when it settles just short of it', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    // The Projection is ≈ 499.4997, and the Coast may rest within 1/1000 of that distance of it.
    const max = projection(0, 1000) - 0.1;
    s.coast({ velocity: 1000, bounds: { max } });
    settle(scheduler);
    expect(s.value).toBe(max);
  });

  it('retargets to the Projection clamped to the bounds when it interrupts a moving Spring', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    const log = record(s);
    void s.setTarget(80);
    scheduler.advance(50);
    void s.coast({ velocity: 1000, bounds: { max: 100 } });
    expect(log).toEqual(['start', 'retarget:80->100']);
    expect(s.target).toBe(100);
  });

  it('moves the crossing point with a Shift', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    s.coast({ velocity: 1000, bounds: { max: 200 } });
    scheduler.advance(50);
    s.shift(-10);
    settle(scheduler);
    expect(s.value).toBe(190);
  });
});

describe('coast in Reduced motion', () => {
  it('glides on sticky by default, so it stops where projection() says', () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler });
    s.coast({ velocity: 1000 });
    expect(s.target).toBeCloseTo(49.4983, 3);
    settle(scheduler);
    expect(s.value).toBe(projection(0, 1000));
  });

  it('Jumps to where it would stop with instant, resolving at once', async () => {
    setReducedMotion(true);
    const scheduler = createTestScheduler();
    const s = spring(0, 'smooth', { scheduler, reducedMotion: 'instant' });
    const done = track(s.coast({ velocity: 1000 }));
    expect(s.value).toBe(projection(0, 1000));
    expect(scheduler.pendingFrames).toBe(0);
    s.coast({ velocity: 1000, bounds: { max: 60 } });
    expect(s.value).toBe(60);
    await flush();
    expect(done.result).toEqual({ finished: true });
  });

  it('glides as usual with keep', () => {
    setReducedMotion(true);
    const s = spring(0, 'smooth', { scheduler: createTestScheduler(), reducedMotion: 'keep' });
    s.coast({ velocity: 1000 });
    expect(s.target).toBeCloseTo(499.4997, 3);
  });
});

describe('group.coast', () => {
  it('coasts each key on its own velocity and bounds, and rests once, after the last member', async () => {
    const scheduler = createTestScheduler();
    const box = group({ x: 0, y: 0 }, 'smooth', { scheduler });
    const rests: string[] = [];
    box.on('rest', () => rests.push('group'));
    box.springs.x.on('rest', () => rests.push('x'));
    box.springs.y.on('rest', () => rests.push('y'));
    const done = track(box.coast({ velocity: { x: 100, y: 2000 }, deceleration: 'firm', bounds: { y: { max: 150 } } }));
    expect(box.target.x).toBeCloseTo(projection(0, 100, 'firm'), 9);
    settle(scheduler);
    // The Group's own listener on y subscribed first, so its rest comes right as y's does.
    expect(rests).toEqual(['x', 'group', 'y']);
    expect(box.value).toEqual({ x: projection(0, 100, 'firm'), y: 150 });
    await flush();
    expect(done.result).toEqual({ finished: true });
  });

  it('keeps the current velocity of keys left out, and resolves false when a member is interrupted', async () => {
    const scheduler = createTestScheduler();
    const box = group({ x: 0, y: 0 }, 'smooth', { scheduler });
    box.setTarget({ x: 100 });
    scheduler.advance(50);
    const vx = box.velocity.x;
    const done = track(box.coast());
    expect(box.velocity.x).toBe(vx);
    box.springs.y.setTarget(10);
    box.springs.x.jump(0);
    await flush();
    expect(done.result).toEqual({ finished: false });
  });
});
