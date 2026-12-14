import { afterEach, describe, expect, it } from 'vitest';
import { setReducedMotion } from '../index.js';
import { selectSnapPoint } from './index.js';

afterEach(() => setReducedMotion('system'));

const points = [0, 100, 200];

describe('selectSnapPoint', () => {
  it('picks the Snap point nearest to where a still pointer was released', () => {
    expect(selectSnapPoint(points, 40, 0)).toBe(0);
    expect(selectSnapPoint(points, 60, 0)).toBe(1);
    expect(selectSnapPoint(points, 260, 0)).toBe(2);
  });

  it('picks the Snap point nearest to the Projection', () => {
    // 10 + 400 / (1000 · -ln 0.998) ≈ 209.8.
    expect(selectSnapPoint(points, 10, 400)).toBe(2);
    // 10 + 400 / (1000 · -ln 0.98) ≈ 29.8.
    expect(selectSnapPoint(points, 10, 400, { deceleration: 'sticky' })).toBe(0);
  });

  describe('a flick that would land back on the current Snap point', () => {
    // On sticky, 600 px/s projects only ≈ 29.7 px.
    const sticky = { deceleration: 'sticky' } as const;

    it('advances one step in its direction', () => {
      expect(selectSnapPoint(points, 10, 600, sticky)).toBe(1);
      expect(selectSnapPoint(points, 110, -600, sticky)).toBe(0);
    });

    it('stays put below the flick velocity, 500 units/s unless given', () => {
      expect(selectSnapPoint(points, 10, 499, sticky)).toBe(0);
      expect(selectSnapPoint(points, 10, 499, { ...sticky, flickVelocity: 300 })).toBe(1);
      expect(selectSnapPoint(points, 10, 600, { ...sticky, flickVelocity: 800 })).toBe(0);
    });

    it('stays at the ends', () => {
      expect(selectSnapPoint(points, 190, 600, sticky)).toBe(2);
      expect(selectSnapPoint(points, 10, -600, sticky)).toBe(0);
    });

    it('steps to the next Snap point along its direction, in any order', () => {
      const unordered = [200, 0, 100];
      expect(selectSnapPoint(unordered, 10, 600, sticky)).toBe(2);
      expect(selectSnapPoint(unordered, 110, 600, sticky)).toBe(0);
      expect(selectSnapPoint(unordered, 110, -600, sticky)).toBe(1);
    });
  });

  it('projects with sticky in Reduced motion', () => {
    setReducedMotion(true);
    // 10 + 400 / (1000 · -ln 0.98) ≈ 29.8, and 400 px/s is no flick.
    expect(selectSnapPoint(points, 10, 400)).toBe(0);
    // A flick still advances one step.
    expect(selectSnapPoint(points, 10, 600)).toBe(1);
  });
});
