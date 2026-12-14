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
    expect(log.at(-2)).toBe('change');
    expect(log.at(-1)).toBe('rest');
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
    expect(changes.at(-1)).toEqual({ value: 7, velocity: 0 });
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
