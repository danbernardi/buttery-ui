import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { selectSnapPoint } from './index.js';

const points = fc.uniqueArray(fc.integer({ min: -1000, max: 1000 }), { minLength: 1, maxLength: 8 });
const position = fc.double({ min: -1500, max: 1500, noNaN: true });
const velocity = fc.double({ min: -5000, max: 5000, noNaN: true });

/** The distance from `position` to the nearest Snap point. */
const gap = (points: number[], position: number) => Math.min(...points.map((p) => Math.abs(p - position)));

describe('selectSnapPoint (property)', () => {
  it('picks the nearest Snap point when released still', () => {
    fc.assert(
      fc.property(points, position, (ps, x) => {
        expect(Math.abs(ps[selectSnapPoint(ps, x, 0)]! - x)).toBe(gap(ps, x));
      }),
      { numRuns: 1000 },
    );
  });

  it('never goes against the Release velocity', () => {
    fc.assert(
      fc.property(points, position, velocity, (ps, x, v) => {
        const start = ps[selectSnapPoint(ps, x, 0)]!;
        expect((ps[selectSnapPoint(ps, x, v)]! - start) * v).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 1000 },
    );
  });

  it('moves on from the Snap point it started at for a flick, unless that one is at the end', () => {
    fc.assert(
      fc.property(points, position, velocity, (ps, x, v) => {
        fc.pre(Math.abs(v) > 500);
        const start = ps[selectSnapPoint(ps, x, 0)]!;
        const atEnd = v > 0 ? start === Math.max(...ps) : start === Math.min(...ps);
        expect(ps[selectSnapPoint(ps, x, v, { deceleration: 'sticky' })] === start).toBe(atEnd);
      }),
      { numRuns: 1000 },
    );
  });
});
