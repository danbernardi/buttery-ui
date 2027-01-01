// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import { createTestScheduler, derive, draw, spring, type PhysicsSetting } from './index.js';

const setting: PhysicsSetting = { stiffness: 300, damping: 20 };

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
