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
