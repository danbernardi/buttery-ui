import { describe, expect, it } from 'vitest';
import { createTestScheduler, spring, type PhysicsSetting, type Spring } from './index.js';

const wobbly: PhysicsSetting = { stiffness: 300, damping: 14, mass: 1 };

/** Records every event of `s`, in order, as `name` (and `retarget:previous->target`). */
function record(s: Spring) {
  const log: string[] = [];
  s.on('start', () => log.push('start'));
  s.on('change', () => log.push('change'));
  s.on('rest', () => log.push('rest'));
  s.on('retarget', ({ previousTarget, target }) => log.push(`retarget:${previousTarget}->${target}`));
  return log;
}

/** Runs frames until nothing is animating. */
function settle(scheduler: ReturnType<typeof createTestScheduler>) {
  for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) scheduler.frame();
}

describe('change event', () => {
  it('fires every frame while moving, with the value and velocity of that frame', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const seen: { value: number; velocity: number }[] = [];
    s.on('change', (motion) => seen.push(motion));

    s.setTarget(1);
    expect(seen).toEqual([]);
    scheduler.frame();
    scheduler.frame();
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ value: s.value, velocity: s.velocity });
    expect(seen[1].value).toBeGreaterThan(seen[0].value);
  });

  it('stops delivering once unsubscribed', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    let calls = 0;
    const off = s.on('change', () => calls++);
    s.setTarget(1);
    scheduler.frame();
    off();
    scheduler.frame();
    expect(calls).toBe(1);
  });

  it('fires the last change with the Target itself, at zero velocity', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    let last: { value: number; velocity: number } | undefined;
    s.on('change', (motion) => (last = motion));
    s.setTarget(1);
    settle(scheduler);
    expect(last).toEqual({ value: 1, velocity: 0 });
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

describe('setTarget promise', () => {
  it('resolves { finished: true } once the Spring reaches Rest, not before', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const done = track(s.setTarget(1));
    scheduler.advance(200);
    await flush();
    expect(done.result).toBeUndefined();
    settle(scheduler);
    await flush();
    expect(done.result).toEqual({ finished: true });
  });

  it('resolves { finished: true } at once when there is nowhere to move', async () => {
    const scheduler = createTestScheduler();
    const s = spring(2, wobbly, { scheduler });
    const done = track(s.setTarget(2));
    await flush();
    expect(done.result).toEqual({ finished: true });
  });

  it('resolves { finished: false } when a Retarget interrupts it, and the new one finishes', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const first = track(s.setTarget(1));
    scheduler.frame();
    const second = track(s.setTarget(2));
    await flush();
    expect(first.result).toEqual({ finished: false });
    expect(second.result).toBeUndefined();
    settle(scheduler);
    await flush();
    expect(second.result).toEqual({ finished: true });
  });

  it('resolves { finished: false } when a Jump interrupts it, and never rejects', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const done = track(s.setTarget(1));
    scheduler.frame();
    s.jump(1);
    settle(scheduler);
    await flush();
    expect(done).toEqual({ result: { finished: false }, rejected: false });
  });

  it('resolves after the rest event has been delivered', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const order: string[] = [];
    s.on('rest', () => order.push('rest'));
    const done = s.setTarget(1).then(() => order.push('resolved'));
    settle(scheduler);
    await done;
    expect(order).toEqual(['rest', 'resolved']);
  });

  it('keeps a new Target set from a rest listener apart from the one that just finished', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    let next: ReturnType<typeof track<{ finished: boolean }>> | undefined;
    const off = s.on('rest', () => {
      off();
      next = track(s.setTarget(2));
    });
    const first = track(s.setTarget(1));
    while (!next) scheduler.frame();
    await flush();
    expect(first.result).toEqual({ finished: true });
    expect(next.result).toBeUndefined();
    settle(scheduler);
    await flush();
    expect(s.value).toBe(2);
    expect(next.result).toEqual({ finished: true });
  });

  it('resolves { finished: false } when a start listener Retargets it straight away', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const off = s.on('start', () => {
      off();
      s.setTarget(-1);
    });
    const first = track(s.setTarget(1));
    await flush();
    expect(first.result).toEqual({ finished: false });
    expect(s.target).toBe(-1);
  });
});

describe('shift', () => {
  it('moves position and Target by the same amount mid-flight, keeping velocity and the promise', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const log = record(s);
    const done = track(s.setTarget(10));
    scheduler.advance(100);
    const before = { value: s.value, velocity: s.velocity };

    s.shift(-50);
    expect(s.target).toBe(-40);
    expect(s.value).toBeCloseTo(before.value - 50, 10);
    expect(s.velocity).toBe(before.velocity);
    expect(log.filter((e) => e !== 'change')).toEqual(['start']);

    settle(scheduler);
    await flush();
    expect(s.value).toBe(-40);
    expect(done.result).toEqual({ finished: true });
  });

  it('moves a Spring at Rest without starting it, firing change', () => {
    const scheduler = createTestScheduler();
    const s = spring(5, wobbly, { scheduler });
    const changes: { value: number; velocity: number }[] = [];
    s.on('change', (motion) => changes.push(motion));
    s.on('start', () => changes.push({ value: NaN, velocity: NaN }));
    s.shift(3);
    expect(s.value).toBe(8);
    expect(s.target).toBe(8);
    expect(changes).toEqual([{ value: 8, velocity: 0 }]);
    expect(scheduler.pendingFrames).toBe(0);
  });
});

describe('setSetting', () => {
  const stiff: PhysicsSetting = { stiffness: 700, damping: 55 };

  it('changes physics mid-flight with no jump, continuing from the current position and velocity', async () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const log = record(s);
    const done = track(s.setTarget(1));
    scheduler.advance(100);
    const before = { value: s.value, velocity: s.velocity };

    s.setSetting(stiff);
    expect(s.value).toBe(before.value);
    expect(s.velocity).toBe(before.velocity);
    expect(s.target).toBe(1);

    // From here it moves exactly like a Spring with the new setting handed the same state.
    const reference = createTestScheduler();
    const r = spring(before.value, stiff, { scheduler: reference });
    r.setTarget(1, { velocity: before.velocity });
    scheduler.advance(50);
    reference.advance(50);
    expect(s.value).toBeCloseTo(r.value, 12);
    expect(s.velocity).toBeCloseTo(r.velocity, 9);

    settle(scheduler);
    await flush();
    expect(done.result).toEqual({ finished: true });
    expect(log.filter((e) => e !== 'change')).toEqual(['start', 'rest']);
  });

  it('uses the new setting for the next motion of a Spring at Rest', () => {
    const one = createTestScheduler();
    const two = createTestScheduler();
    const s = spring(0, wobbly, { scheduler: one });
    const r = spring(0, stiff, { scheduler: two });
    s.setSetting(stiff);
    expect(one.pendingFrames).toBe(0);
    s.setTarget(1);
    r.setTarget(1);
    one.advance(80);
    two.advance(80);
    expect(s.value).toBe(r.value);
  });
});

describe('start and rest events', () => {
  it('fire start when leaving Rest, change each frame, then rest in the frame it settles', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const log = record(s);

    s.setTarget(1);
    expect(log).toEqual(['start']);
    scheduler.frame();
    expect(log).toEqual(['start', 'change']);

    let restValue: number | undefined;
    s.on('rest', () => (restValue = s.value));
    settle(scheduler);
    expect(log[log.length - 2]).toBe('change');
    expect(log[log.length - 1]).toBe('rest');
    expect(log.filter((e) => e !== 'change')).toEqual(['start', 'rest']);
    expect(restValue).toBe(1);
  });

  it('fires retarget, not start, when a moving Spring gets a new Target, carrying both Targets', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const log = record(s);
    s.setTarget(1);
    scheduler.frame();
    s.setTarget(-2);
    expect(log).toEqual(['start', 'change', 'retarget:1->-2']);
    scheduler.frame();
    s.setTarget(5, { velocity: 10 });
    expect(log).toEqual(['start', 'change', 'retarget:1->-2', 'change', 'retarget:-2->5']);
    settle(scheduler);
    expect(log.filter((e) => e !== 'change')).toEqual(['start', 'retarget:1->-2', 'retarget:-2->5', 'rest']);
  });

  it('does not fire retarget when setting a Target from Rest', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const log = record(s);
    s.setTarget(1);
    settle(scheduler);
    s.setTarget(2);
    expect(log.filter((e) => e !== 'change')).toEqual(['start', 'rest', 'start']);
  });

  it('fires change then rest at once when a moving Spring Jumps, and nothing on later frames', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const log = record(s);
    const changes: { value: number; velocity: number }[] = [];
    s.on('change', (motion) => changes.push(motion));
    s.setTarget(1);
    scheduler.frame();
    s.jump(7);
    expect(log).toEqual(['start', 'change', 'change', 'rest']);
    expect(changes[changes.length - 1]).toEqual({ value: 7, velocity: 0 });
    scheduler.frame();
    expect(log).toHaveLength(4);
  });

  it('fires only change when a Spring at Rest Jumps elsewhere', () => {
    const scheduler = createTestScheduler();
    const s = spring(0, wobbly, { scheduler });
    const log = record(s);
    s.jump(4);
    s.jump(4);
    expect(log).toEqual(['change']);
  });

  it('does not fire when setting the Target it already rests at', () => {
    const scheduler = createTestScheduler();
    const s = spring(3, wobbly, { scheduler });
    const log = record(s);
    s.setTarget(3);
    scheduler.frame();
    expect(log).toEqual([]);
  });
});
