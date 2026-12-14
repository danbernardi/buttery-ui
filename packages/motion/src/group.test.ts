import { describe, expect, it } from 'vitest';
import { createTestScheduler, group, spring, type PhysicsSetting } from './index.js';

const wobbly: PhysicsSetting = { stiffness: 300, damping: 14, mass: 1 };

describe('group', () => {
  it('creates one Spring per named key, at Rest at its initial value', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 10, y: -5, scale: 1 }, wobbly, { scheduler });

    expect(Object.keys(g.springs)).toEqual(['x', 'y', 'scale']);
    expect(g.springs.x.value).toBe(10);
    expect(g.springs.y.value).toBe(-5);
    expect(g.springs.scale.value).toBe(1);
    expect(g.value).toEqual({ x: 10, y: -5, scale: 1 });
    expect(g.velocity).toEqual({ x: 0, y: 0, scale: 0 });
    expect(g.target).toEqual({ x: 10, y: -5, scale: 1 });
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('gives every member the shared setting', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    const reference = spring(0, wobbly, { scheduler });

    g.setTarget({ x: 100, y: 100 });
    reference.setTarget(100);
    scheduler.advance(150);

    expect(g.springs.x.value).toBe(reference.value);
    expect(g.springs.y.value).toBe(reference.value);
    expect(g.velocity).toEqual({ x: reference.velocity, y: reference.velocity });
  });

  it.each([['bouncy' as const], [{ duration: 0.4, bounce: 0.2 }]])('accepts any setting form: %j', (setting) => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0 }, setting, { scheduler });
    const reference = spring(0, setting, { scheduler });
    g.setTarget({ x: 100 });
    reference.setTarget(100);
    scheduler.advance(150);
    expect(g.springs.x.value).toBe(reference.value);
  });

  it('defaults to the smooth Preset', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0 }, undefined, { scheduler });
    const reference = spring(0, 'smooth', { scheduler });
    g.setTarget({ x: 100 });
    reference.setTarget(100);
    scheduler.advance(150);
    expect(g.springs.x.value).toBe(reference.value);
  });

  it('changes every member’s setting at once, mid-flight', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    const reference = spring(0, wobbly, { scheduler });
    g.setTarget({ x: 100, y: 100 });
    reference.setTarget(100);
    scheduler.advance(100);

    g.setSetting('snappy');
    reference.setSetting('snappy');
    scheduler.advance(100);

    expect(g.value).toEqual({ x: reference.value, y: reference.value });
  });

  it('lets one member take different physics without affecting the others', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    g.springs.y.setSetting('gentle');
    g.setTarget({ x: 100, y: 100 });
    scheduler.advance(100);
    expect(g.springs.x.value).not.toBe(g.springs.y.value);
  });
});

describe('group.setTarget', () => {
  it('moves only the keys it is given', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0, scale: 1 }, wobbly, { scheduler });
    const yChanges: number[] = [];
    g.springs.y.on('change', ({ value }) => yChanges.push(value));

    g.setTarget({ x: 100, scale: 2 });
    scheduler.advance(100);

    expect(g.target).toEqual({ x: 100, y: 0, scale: 2 });
    expect(g.springs.x.value).toBeGreaterThan(0);
    expect(g.springs.scale.value).toBeGreaterThan(1);
    expect(g.springs.y.value).toBe(0);
    expect(yChanges).toEqual([]);
  });

  it('hands each key its own initial velocity (a Velocity handoff)', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });

    g.setTarget({ x: 0, y: 0 }, { velocity: { x: 500 } });

    expect(g.velocity).toEqual({ x: 500, y: 0 });
    scheduler.frame();
    expect(g.springs.x.value).toBeGreaterThan(0);
    expect(g.springs.y.value).toBe(0);
  });
});

/** Tracks a promise's outcome without awaiting it, so frames can run in between. */
function track<T>(promise: Promise<T>) {
  const state: { result?: T; rejected: boolean } = { rejected: false };
  promise.then(
    (result) => (state.result = result),
    () => (state.rejected = true),
  );
  return state;
}

/** Lets pending promise callbacks run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('group.setTarget promise', () => {
  it('resolves { finished: true } once every member is at Rest, not before', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    g.springs.y.setSetting({ stiffness: 2000, damping: 90, mass: 1 });
    let yRested = false;
    g.springs.y.on('rest', () => (yRested = true));

    const done = track(g.setTarget({ x: 100, y: 100 }));
    while (!yRested) scheduler.frame();
    await flush();
    expect(done.result).toBeUndefined();

    settle(scheduler);
    await flush();
    expect(done.result).toEqual({ finished: true });
    expect(done.rejected).toBe(false);
  });

  it('waits for members it did not set that are still moving', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    g.springs.y.setTarget(1000);

    const done = track(g.setTarget({ x: 1 }));
    scheduler.advance(400);
    await flush();
    expect(done.result).toBeUndefined();

    settle(scheduler);
    await flush();
    expect(done.result).toEqual({ finished: true });
  });

  it('resolves { finished: false } as soon as a member it set is interrupted', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    const done = track(g.setTarget({ x: 100, y: 100 }));
    scheduler.advance(100);

    g.springs.y.setTarget(-50);
    await flush();
    expect(done.result).toEqual({ finished: false });
  });

  it('resolves { finished: false } when a later Group call retargets one of its keys', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    const first = track(g.setTarget({ x: 100, y: 100 }));
    scheduler.advance(100);

    const second = track(g.setTarget({ y: 0 }));
    await flush();
    expect(first.result).toEqual({ finished: false });

    settle(scheduler);
    await flush();
    expect(second.result).toEqual({ finished: true });
  });

  it('is not interrupted by setting keys it did not set', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    const done = track(g.setTarget({ x: 100 }));
    scheduler.advance(100);
    g.setTarget({ y: 50 });
    g.springs.y.jump(20);

    settle(scheduler);
    await flush();
    expect(done.result).toEqual({ finished: true });
  });

  it('resolves { finished: false } if a member it set moves away after arriving, before the Group rests', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    g.springs.x.setSetting({ stiffness: 2000, damping: 90, mass: 1 });
    let xRested = false;
    g.springs.x.on('rest', () => (xRested = true));

    const done = track(g.setTarget({ x: 100, y: 100 }));
    while (!xRested) scheduler.frame();
    await flush();
    g.springs.x.jump(0);

    settle(scheduler);
    await flush();
    expect(done.result).toEqual({ finished: false });
  });

  it('resolves { finished: true } at once when there is nowhere to move', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 5, y: 0 }, wobbly, { scheduler });
    const done = track(g.setTarget({ x: 5 }));
    await flush();
    expect(done.result).toEqual({ finished: true });
    expect(track(g.setTarget({})).rejected).toBe(false);
  });
});

/** Runs frames until nothing is animating. */
function settle(scheduler: ReturnType<typeof createTestScheduler>) {
  for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) scheduler.frame();
}

describe('group events', () => {
  it('fires rest once, in the frame the last member comes to Rest', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    // y has stiffer physics, so it comes to Rest well before x.
    g.springs.y.setSetting({ stiffness: 2000, damping: 90, mass: 1 });
    const log: string[] = [];
    g.springs.y.on('rest', () => log.push(`y rest at ${scheduler.time}`));
    g.on('rest', () => log.push(`group rest at ${scheduler.time}, motion ${JSON.stringify([g.value, g.velocity])}`));
    let xRestAt = NaN;
    g.springs.x.on('rest', () => (xRestAt = scheduler.time));

    g.setTarget({ x: 100, y: 100 });
    settle(scheduler);

    expect(log).toHaveLength(2);
    expect(log[0]).toMatch(/^y rest/);
    // Every member is at Rest at its Target by the time the Group's rest fires.
    expect(log[1]).toBe(`group rest at ${xRestAt}, motion ${JSON.stringify([{ x: 100, y: 100 }, { x: 0, y: 0 }])}`);
  });

  it('fires start once, when the first member leaves Rest', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    let starts = 0;
    g.on('start', () => starts++);

    g.setTarget({ x: 100, y: 100 });
    expect(starts).toBe(1);
    scheduler.advance(50);
    g.setTarget({ x: -100 });
    expect(starts).toBe(1);
    settle(scheduler);
    g.springs.y.setTarget(0);
    expect(starts).toBe(2);
  });

  it('counts a member moved on its own: the Group rests only once it does', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    let rests = 0;
    g.on('rest', () => rests++);

    g.setTarget({ x: 100 });
    scheduler.advance(100);
    g.springs.y.setTarget(50);
    g.springs.x.jump(100);
    expect(rests).toBe(0);
    g.springs.y.jump(50);
    expect(rests).toBe(1);
  });

  it('stops delivering once unsubscribed', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0 }, wobbly, { scheduler });
    let calls = 0;
    const off = g.on('start', () => calls++);
    off();
    g.setTarget({ x: 1 });
    expect(calls).toBe(0);
  });
});
