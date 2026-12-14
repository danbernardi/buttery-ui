// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import { createTestScheduler, draw, spring, stretch, tilt, type PhysicsSetting } from './index.js';

const setting: PhysicsSetting = { stiffness: 300, damping: 20 };

describe('stretch', () => {
  it('stretches along the motion and squashes across it, preserving volume, and is neutral at Rest', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const { along, across } = stretch(x);
    const el = document.createElement('div');
    draw(el, { along, across }, ({ along, across }) => ({ '--along': along.value, '--across': across.value }));
    expect(el.style.getPropertyValue('--along')).toBe('1');
    expect(el.style.getPropertyValue('--across')).toBe('1');

    x.setTarget(500);
    let most = 1;
    while (scheduler.pendingFrames > 0) {
      scheduler.frame();
      expect(along.value * across.value).toBeCloseTo(1, 12);
      expect(along.value).toBeGreaterThanOrEqual(1);
      most = Math.max(most, along.value);
    }
    expect(most).toBeGreaterThan(1.05);
    expect(el.style.getPropertyValue('--along')).toBe('1');
    expect(el.style.getPropertyValue('--across')).toBe('1');
  });

  it('stretches more the faster it moves, up to max', () => {
    const scheduler = createTestScheduler();
    const slow = spring(0, setting, { scheduler });
    const fast = spring(0, setting, { scheduler });
    const slowStretch = stretch(slow, { max: 0.5 });
    const fastStretch = stretch(fast, { max: 0.5 });
    slow.setTarget(0, { velocity: 200 });
    fast.setTarget(0, { velocity: -1e6 });
    expect(slowStretch.along.value).toBeGreaterThan(1);
    expect(fastStretch.along.value).toBeGreaterThan(slowStretch.along.value);
    expect(fastStretch.along.value).toBeCloseTo(1.5, 6);
    expect(fastStretch.across.value).toBeCloseTo(1 / 1.5, 6);
  });

  it('stops following its source once disposed', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const s = stretch(x);
    s.dispose();
    x.setTarget(500);
    scheduler.frame();
    expect(s.along.value).toBe(1);
    expect(s.across.value).toBe(1);
  });
});

describe('tilt', () => {
  it('leans with the velocity, either way, and returns to neutral at Rest', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, setting, { scheduler });
    const angle = tilt(x, { max: 20 });
    const el = document.createElement('div');
    draw(el, { angle }, ({ angle }) => ({ transform: `rotate(${angle.value}deg)` }));
    expect(el.style.transform).toBe('rotate(0deg)');

    x.setTarget(400);
    scheduler.frame();
    expect(angle.value).toBeGreaterThan(0);
    x.setTarget(-400, { velocity: -3000 });
    scheduler.frame();
    expect(angle.value).toBeLessThan(0);
    expect(angle.value).toBeGreaterThanOrEqual(-20);

    scheduler.advance(5000);
    expect(angle.value).toBe(0);
    expect(el.style.transform).toBe('rotate(0deg)');
  });
});
