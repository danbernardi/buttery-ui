import { describe, expect, it, vi } from 'vitest';
import {
  createTestScheduler,
  group,
  onFrame,
  setReducedMotion,
  spring,
  timeControl,
  type PhysicsSetting,
  type SpringResult,
  type TestScheduler,
} from './index.js';

const wobbly: PhysicsSetting = { stiffness: 300, damping: 14 };

/** A callback that always throws an error with `message`. */
const broken = (message = 'broken') => () => {
  throw new Error(message);
};

/** Runs every frame left, and returns the message of each frame that threw. */
function settle(scheduler: TestScheduler) {
  const errors: string[] = [];
  for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) {
    try {
      scheduler.frame();
    } catch (error) {
      errors.push((error as Error).message);
    }
  }
  return errors;
}

/** Follows a promise's result, to read it after frames have run. */
function track(promise: Promise<SpringResult>) {
  const state: { result?: SpringResult } = {};
  void promise.then((result) => (state.result = result));
  return state;
}

/** Lets pending promise callbacks run. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('a draw that throws', () => {
  it('runs once in each frame its source moves, and no more once the source is at Rest', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    let calls = 0;
    onFrame({ x }, ({ x }) => {
      if (x.value !== 0) {
        calls++;
        throw new Error('broken');
      }
    });
    const drawn: number[] = [];
    onFrame({ x }, ({ x }) => drawn.push(x.value));
    let changes = 0;
    x.on('change', () => changes++);

    x.setTarget(100);
    const errors = settle(scheduler);
    expect(x.value).toBe(100);
    expect(drawn[drawn.length - 1]).toBe(100);
    expect(calls).toBe(changes);
    expect(errors).toHaveLength(changes);
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('runs again when a source next moves', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    const seen: number[] = [];
    onFrame({ x }, ({ x }) => {
      if (x.value === 1) throw new Error('broken');
      seen.push(x.value);
    });
    x.jump(1);
    expect(() => scheduler.frame()).toThrow('broken');
    expect(scheduler.pendingFrames).toBe(0);
    x.jump(2);
    scheduler.frame();
    expect(seen).toEqual([0, 2]);
  });

  it('throws to the caller on its immediate first run', () => {
    const x = spring(0, wobbly, { scheduler: createTestScheduler() });
    expect(() => onFrame({ x }, broken())).toThrow('broken');
  });
});

describe('a listener that throws in a frame', () => {
  it('stops no other Spring, listener or draw, and its own Spring still comes to Rest', async () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    const y = spring(0, wobbly, { scheduler });
    const order: string[] = [];
    x.on('change', () => {
      order.push('first');
      throw new Error('broken');
    });
    x.on('change', () => order.push('second'));
    const rest = vi.fn();
    x.on('rest', rest);
    let drawn = { x: 0, y: 0 };
    onFrame({ x, y }, ({ x, y }) => (drawn = { x: x.value, y: y.value }));

    const done = track(x.setTarget(100));
    y.setTarget(50);
    expect(() => scheduler.frame()).toThrow('broken');
    expect(order).toEqual(['first', 'second']);
    expect(y.value).toBeGreaterThan(0);
    expect(drawn).toEqual({ x: x.value, y: y.value });

    settle(scheduler);
    await flush();
    expect(drawn).toEqual({ x: 100, y: 50 });
    expect(rest).toHaveBeenCalledTimes(1);
    expect(done.result).toEqual({ finished: true });
    expect(scheduler.pendingFrames).toBe(0);
  });

  it('rethrows the first error of the frame, unchanged, whatever was thrown', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    const y = spring(0, wobbly, { scheduler });
    x.on('change', () => {
      throw undefined;
    });
    y.on('change', broken('later'));
    onFrame({ x }, ({ x }) => {
      if (x.value !== 0) throw new Error('last');
    });
    x.setTarget(1);
    y.setTarget(1);
    let thrown: unknown = 'nothing';
    try {
      scheduler.frame();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeUndefined();
  });

  it('reports the error once: the next frame is clean', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    const off = x.on('change', broken());
    x.setTarget(1);
    expect(() => scheduler.frame()).toThrow('broken');
    off();
    expect(settle(scheduler)).toEqual([]);
  });

  it('follows the same rules in a frame run by step()', async () => {
    const scheduler = createTestScheduler();
    const time = timeControl(scheduler);
    const x = spring(0, wobbly, { scheduler });
    const y = spring(0, wobbly, { scheduler });
    x.on('change', broken('change'));
    x.on('rest', broken('rest'));
    const drawn: number[] = [];
    onFrame({ y }, ({ y }) => drawn.push(y.value));
    time.pause();
    const done = track(x.setTarget(1));
    y.setTarget(1);
    expect(() => time.step(10_000)).toThrow('change');
    await flush();
    expect(drawn).toEqual([0, 1]);
    expect(done.result).toEqual({ finished: true });
    time.resume();
    expect(scheduler.pendingFrames).toBe(0);
  });
});

describe('the test scheduler', () => {
  it('runs every callback requested for a frame, then throws the first error', () => {
    const scheduler = createTestScheduler();
    const ran = vi.fn();
    scheduler.requestFrame(broken('first'));
    scheduler.requestFrame(broken('second'));
    scheduler.requestFrame(ran);
    expect(() => scheduler.frame()).toThrow('first');
    expect(ran).toHaveBeenCalledWith(scheduler.time);
    expect(scheduler.pendingFrames).toBe(0);
  });
});

describe('a listener that throws outside a frame', () => {
  it('lets a Jump finish: at Rest at the new value, with rest fired and the promise resolved', async () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    const done = track(x.setTarget(100));
    scheduler.frame();
    const log: string[] = [];
    x.on('change', broken('change'));
    x.on('change', () => log.push('change'));
    x.on('rest', () => {
      log.push('rest');
      throw new Error('rest');
    });
    expect(() => x.jump(7)).toThrow('change');
    expect(log).toEqual(['change', 'rest']);
    expect(x.atRest).toBe(true);
    expect(x.value).toBe(7);
    await flush();
    expect(done.result).toEqual({ finished: false });
  });

  it('lets a setTarget() start the move, then throws to its caller', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    x.on('start', broken('start'));
    x.on('retarget', broken('retarget'));
    expect(() => x.setTarget(100)).toThrow('start');
    expect(() => x.setTarget(50)).toThrow('retarget');
    settle(scheduler);
    expect(x.value).toBe(50);
  });

  it('reaches a listener that makes the call, which can catch it', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, wobbly, { scheduler });
    const y = spring(0, wobbly, { scheduler });
    y.on('change', broken('inner'));
    let caught: unknown;
    x.on('change', () => {
      try {
        y.jump(1);
      } catch (error) {
        caught = error;
      }
    });
    x.jump(1);
    expect(caught).toEqual(new Error('inner'));
  });
});

describe('a Group whose listeners throw', () => {
  it('still fires start and rest once per motion, and settles its promise', async () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    const log: string[] = [];
    g.springs.x.on('change', broken());
    g.springs.x.on('rest', broken());
    g.on('start', () => log.push('start'));
    g.on('rest', () => log.push('rest'));
    const done = track(g.setTarget({ x: 100, y: 50 }));
    settle(scheduler);
    await flush();
    expect(log).toEqual(['start', 'rest']);
    expect(g.atRest).toBe(true);
    expect(done.result).toEqual({ finished: true });

    g.setTarget({ x: 0 });
    expect(() => g.springs.x.jump(5)).toThrow('broken');
    expect(log).toEqual(['start', 'rest', 'start', 'rest']);
    expect(g.atRest).toBe(true);
  });

  it('sets every member before it throws to the caller of setTarget() or coast()', () => {
    const scheduler = createTestScheduler();
    const g = group({ x: 0, y: 0 }, wobbly, { scheduler });
    g.on('start', broken('start'));
    g.springs.x.on('retarget', broken('retarget'));
    expect(() => g.setTarget({ x: 100, y: 50 })).toThrow('start');
    expect(g.target).toEqual({ x: 100, y: 50 });
    expect(() => g.coast({ velocity: { x: 0, y: 0 } })).toThrow('retarget');
    expect(g.target).toEqual({ x: 0, y: 0 });
  });

  it('Jumps every member in Reduced motion before it throws', () => {
    setReducedMotion(true);
    try {
      const g = group({ x: 0, y: 0 }, wobbly, { scheduler: createTestScheduler(), reducedMotion: 'instant' });
      g.springs.x.on('change', broken());
      expect(() => g.setTarget({ x: 1, y: 2 })).toThrow('broken');
      expect(g.value).toEqual({ x: 1, y: 2 });
    } finally {
      setReducedMotion('system');
    }
  });
});
