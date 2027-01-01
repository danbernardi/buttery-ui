// @vitest-environment jsdom
/// <reference lib="dom" />
import { afterEach, describe, expect, it } from 'vitest';
import {
  createTestScheduler,
  derive,
  draw,
  isReducedMotion,
  setReducedMotion,
  spring,
  stretch,
  tilt,
  type PhysicsSetting,
} from './index.js';

const setting: PhysicsSetting = { stiffness: 300, damping: 20 };

afterEach(() => setReducedMotion('system'));

describe('derive', () => {
  it('receives the value and velocity of each source', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const y = spring(10, setting, { scheduler });
    const seen: unknown[] = [];
    const sum = derive({ x, y }, (samples) => {
      seen.push(samples);
      return samples.x.value + samples.y.value;
    });
    expect(sum.value).toBe(10);

    x.setTarget(100, { velocity: 50 });
    scheduler.frame();
    expect(sum.value).toBeCloseTo(x.value + 10, 10);
    expect(seen[seen.length - 1]).toEqual({
      x: { value: x.value, velocity: x.velocity },
      y: { value: 10, velocity: 0 },
    });
    expect(x.velocity).not.toBe(0);
  });

  it('is drawn like a Spring, on every frame a source moves', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const half = derive({ x }, ({ x }) => x.value / 2);
    const el = document.createElement('div');
    draw(el, { half }, ({ half }) => ({ '--half': half.value }));
    expect(el.style.getPropertyValue('--half')).toBe('0');

    x.setTarget(100);
    scheduler.frame();
    expect(Number(el.style.getPropertyValue('--half'))).toBeCloseTo(x.value / 2, 10);
    expect(x.value).toBeGreaterThan(0);
    scheduler.advance(5000);
    expect(el.style.getPropertyValue('--half')).toBe('50');
  });

  it('is recomputed only in frames where a source moved, at most once per frame', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const y = spring(0, setting, { scheduler });
    const other = spring(0, setting, { scheduler });
    let runs = 0;
    const sum = derive({ x, y }, ({ x, y }) => {
      runs++;
      return x.value + y.value;
    });
    const el = document.createElement('div');
    draw(el, { sum, x }, ({ sum, x }) => ({ '--sum': sum.value + sum.velocity, '--x': x.value }));
    runs = 0;

    // Both sources move: one recompute per frame, however often it is read.
    x.setTarget(100);
    y.setTarget(100);
    scheduler.frame();
    const reads = [sum.value, sum.velocity, sum.value];
    expect(reads[2]).toBe(reads[0]);
    expect(runs).toBe(1);

    // Neither source moves: no recompute, even while something else animates.
    scheduler.advance(5000);
    runs = 0;
    other.setTarget(100);
    scheduler.advance(1000);
    expect(sum.value).toBe(200);
    expect(runs).toBe(0);
  });

  it('feeds other Derived values, with the rate its value changes at as its velocity', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const half = derive({ x }, ({ x }) => x.value / 2);
    const seen: { value: number; velocity: number }[] = [];
    const quarter = derive({ half }, ({ half }) => {
      seen.push(half);
      return half.value / 2;
    });
    const el = document.createElement('div');
    draw(el, { quarter }, ({ quarter }) => ({ '--quarter': quarter.value }));
    expect(quarter.velocity).toBe(0);

    x.setTarget(100);
    for (let frame = 0; frame < 6; frame++) {
      scheduler.frame();
      expect(quarter.value).toBeCloseTo(x.value / 4, 10);
      expect(seen[seen.length - 1]).toEqual({ value: half.value, velocity: half.velocity });
    }
    // Mid-flight, it moves at half the speed of x (measured over the last frame, so close to it).
    expect(x.velocity).toBeGreaterThan(100);
    expect(half.velocity).toBeGreaterThan(0);
    expect(Math.abs(half.velocity - x.velocity / 2)).toBeLessThan(0.15 * (x.velocity / 2));
    expect(Math.abs(quarter.velocity - x.velocity / 4)).toBeLessThan(0.15 * (x.velocity / 4));

    // At Rest, every velocity is 0.
    scheduler.advance(5000);
    expect(el.style.getPropertyValue('--quarter')).toBe('25');
    expect(half.velocity).toBe(0);
    expect(quarter.velocity).toBe(0);
  });

  it('reads a Source of your own again only when an engine source beside it moves', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const own = { value: 10, velocity: 0 };
    const alone = derive({ own }, ({ own }) => own.value);
    const sum = derive({ x, own }, ({ x, own }) => x.value + own.value);
    expect([alone.value, sum.value]).toEqual([10, 10]);
    own.value = 20;
    expect([alone.value, sum.value]).toEqual([10, 10]);
    x.jump(1);
    expect([alone.value, sum.value]).toEqual([10, 21]);
  });

  it('stops following its sources once disposed', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    let runs = 0;
    const double = derive({ x }, ({ x }) => {
      runs++;
      return x.value * 2;
    });
    const el = document.createElement('div');
    draw(el, { double }, ({ double }) => ({ '--double': double.value }));
    double.dispose();
    double.dispose();
    runs = 0;

    x.setTarget(100);
    scheduler.advance(1000);
    expect(runs).toBe(0);
    expect(double.value).toBe(0);
    expect(el.style.getPropertyValue('--double')).toBe('0');
  });
});

describe('a disposed Derived value', () => {
  it('keeps its value and velocity when Reduced motion changes, without calling fn again', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    let runs = 0;
    const double = derive({ x }, ({ x }) => {
      runs++;
      return isReducedMotion() ? -1 : x.value * 2;
    });
    const quadruple = derive({ double }, ({ double }) => double.value * 2);
    x.setTarget(100);
    scheduler.frame();
    expect(double.value).toBeGreaterThan(0);
    scheduler.frame();
    quadruple.dispose();
    double.dispose();
    const kept = [double.value, double.velocity, quadruple.value, quadruple.velocity];
    expect(double.velocity).toBeGreaterThan(0);
    runs = 0;

    for (const reduced of [true, false]) {
      setReducedMotion(reduced);
      scheduler.frame();
      expect([double.value, double.velocity, quadruple.value, quadruple.velocity]).toEqual(kept);
      double.dispose();
      expect(double.value).toBe(kept[0]);
    }
    expect(runs).toBe(0);
  });

  it('keeps an Effect as it was when Reduced motion changes', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const lean = tilt(x);
    const s = stretch(x);
    x.setTarget(1000);
    scheduler.advance(50);
    lean.dispose();
    s.dispose();
    const kept = [lean.value, s.along.value, s.across.value];
    expect(kept[0]).toBeGreaterThan(1);
    expect(kept[1]).toBeGreaterThan(1.01);

    setReducedMotion(true);
    expect([lean.value, s.along.value, s.across.value]).toEqual(kept);
  });
});

describe("a Derived value's velocity after a Rest", () => {
  const FRAME = 1000 / 60;
  /** How fast a value went from `from` to `to` in `ms`, in units per second. */
  const average = (from: number, to: number, ms = FRAME) => ((to - from) / ms) * 1000;

  it('is the average over the first frame of the move, however long the Rest was', () => {
    for (const rest of [100, 5000, 600_000]) {
      const scheduler = createTestScheduler();
      const x = spring(0, setting, { scheduler });
      const same = derive({ x }, ({ x }) => x.value);
      const half = derive({ same }, ({ same }) => same.value / 2);
      draw(document.createElement('div'), { half }, ({ half }) => ({ '--half': half.value }));
      x.setTarget(100);
      scheduler.advance(5000);
      expect(x.atRest).toBe(true);
      scheduler.advance(rest);

      x.setTarget(1000);
      expect([same.velocity, half.velocity]).toEqual([0, 0]);
      scheduler.frame();
      expect(x.value).toBeGreaterThan(110);
      expect(same.velocity).toBeCloseTo(average(100, x.value), 3);
      expect(half.velocity).toBeCloseTo(average(50, x.value / 2), 3);
    }
  });

  it('is right on the first move of all, and when nothing read it since before the Rest', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const same = derive({ x }, ({ x }) => x.value);
    const half = derive({ same }, ({ same }) => same.value / 2);
    scheduler.advance(5000);
    x.setTarget(100);
    scheduler.frame();
    expect(same.velocity).toBeCloseTo(average(0, x.value), 3);
    expect(half.velocity).toBeCloseTo(average(0, x.value / 2), 3);

    scheduler.advance(10_000);
    x.setTarget(1000);
    scheduler.frame();
    expect(same.velocity).toBeCloseTo(average(100, x.value), 3);
    expect(half.velocity).toBeCloseTo(average(50, x.value / 2), 3);
  });

  it('counts only the time since the move started, when it starts between two frames', () => {
    let now = 0;
    let next: ((time: number) => void) | undefined;
    const scheduler = { now: () => now, requestFrame: (callback: (time: number) => void) => void (next = callback) };
    const x = spring(0, setting, { scheduler });
    const same = derive({ x }, ({ x }) => x.value);
    now = 9000;
    x.setTarget(100);
    // The first frame is stamped before the move started: nothing has moved yet.
    next!(8995);
    expect(same.velocity).toBe(0);
    next!(9010);
    expect(same.velocity).toBeCloseTo(average(0, x.value, 10), 3);
    expect(x.value).toBeGreaterThan(0);
  });

  it('leaves out a Jump made just before the move', () => {
    const scheduler = createTestScheduler();
    const x = spring(500, setting, { scheduler });
    const y = spring(500, setting, { scheduler });
    const sum = derive({ x, y }, ({ x, y }) => x.value + y.value);
    scheduler.advance(5000);
    x.jump(0);
    y.jump(0);
    x.setTarget(100);
    scheduler.frame();
    expect(sum.velocity).toBeCloseTo(average(0, x.value), 3);
  });

  it('is right when another Spring kept the frames running, and a source Jumps as the move starts', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const y = spring(0, setting, { scheduler });
    const other = spring(0, { stiffness: 1, damping: 0.1 }, { scheduler });
    const sum = derive({ x, y }, ({ x, y }) => x.value + y.value);
    other.setTarget(100);
    scheduler.advance(5000);
    x.setTarget(100);
    y.jump(1);
    scheduler.frame();
    expect(sum.velocity).toBeCloseTo(average(0, x.value + 1), 3);
  });

  it('sees a velocity given to a source at once, before the first frame of its move', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const speed = derive({ x }, ({ x }) => x.velocity);
    draw(document.createElement('div'), { speed }, ({ speed }) => ({ '--speed': speed.value }));
    x.jump(1);
    scheduler.advance(5000);
    x.setTarget(100, { velocity: 600 });
    expect([speed.value, speed.velocity]).toEqual([600, 0]);
    scheduler.frame();
    expect(speed.velocity).toBeCloseTo(average(600, x.velocity), 3);
  });

  it('is measured between the last two reads while the sources keep moving', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const same = derive({ x }, ({ x }) => x.value);
    x.setTarget(1000);
    scheduler.frame();
    const from = same.value;
    for (let frame = 0; frame < 4; frame++) scheduler.frame();
    expect(same.velocity).toBeCloseTo(average(from, x.value, 4 * FRAME), 3);
  });

  it('follows a Source of your own, which reports no moves', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const mine = { value: 0, velocity: 60 };
    const sum = derive({ x, mine }, ({ x, mine }) => x.value + mine.value);
    expect([sum.value, sum.velocity]).toEqual([0, 0]);
    x.setTarget(100);
    mine.value = 1;
    scheduler.frame();
    expect(sum.velocity).toBeCloseTo(average(0, x.value + 1), 3);
  });
});

describe('a Derived value whose fn throws', () => {
  it('throws to whoever reads it, not to whoever moves its source', () => {
    const scheduler = createTestScheduler();
    const x = spring(-1, setting, { scheduler });
    const root = derive({ x }, ({ x }) => {
      if (x.value < 0) throw new Error('negative');
      return Math.sqrt(x.value);
    });
    expect(() => root.value).toThrow('negative');
    expect(() => x.jump(-4)).not.toThrow();
    expect(() => root.value).toThrow('negative');
    x.jump(4);
    expect(root.value).toBe(2);
  });

  it('throws on every read, in the same frame too, until it succeeds', () => {
    const scheduler = createTestScheduler();
    const x = spring(1, setting, { scheduler });
    let broken = false;
    const same = derive({ x }, ({ x }) => {
      if (broken) throw new Error('broken');
      return x.value;
    });
    expect(same.value).toBe(1);
    broken = true;
    x.setTarget(100);
    scheduler.frame();
    for (let i = 0; i < 2; i++) {
      expect(() => same.value).toThrow('broken');
      expect(() => same.velocity).toThrow('broken');
    }
    broken = false;
    expect(same.value).toBe(x.value);
    expect(same.velocity).toBeCloseTo(((x.value - 1) / (1000 / 60)) * 1000, 3);
  });

  it('measures its velocity from the last value it did compute', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    let broken = false;
    const same = derive({ x }, ({ x }) => {
      if (broken) throw new Error('broken');
      return x.value;
    });
    x.setTarget(100);
    scheduler.frame();
    const from = same.value;
    broken = true;
    scheduler.frame();
    expect(() => same.value).toThrow('broken');
    broken = false;
    scheduler.frame();
    expect(same.velocity).toBeCloseTo(((x.value - from) / (2000 / 60)) * 1000, 3);
  });

  it('is disposed even if its last computation throws: it keeps its last value, and fn is not called again', () => {
    const scheduler = createTestScheduler();
    const x = spring(1, setting, { scheduler });
    let broken = false;
    let runs = 0;
    const same = derive({ x }, ({ x }) => {
      runs++;
      if (broken) throw new Error('broken');
      return x.value;
    });
    expect(same.value).toBe(1);
    x.setTarget(100);
    scheduler.frame();
    broken = true;
    expect(() => same.dispose()).toThrow('broken');
    runs = 0;
    scheduler.advance(5000);
    x.jump(5);
    expect(same.value).toBe(1);
    same.dispose();
    expect(runs).toBe(0);
  });
});
