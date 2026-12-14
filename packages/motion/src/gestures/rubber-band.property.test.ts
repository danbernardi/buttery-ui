import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { rubberBand } from './index.js';
import { unRubberBand } from './rubber-band.js';

/** A double between `min` and `max`, with no subnormals: no drag measures 1e-320 px. */
const double = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true }).map((x) => (Math.abs(x) < 1e-300 ? 0 : x));

const value = double(-1e6, 1e6);
const range = double(1, 2000);
/** Bounds with min ≤ max. */
const bounds = fc.tuple(double(-1000, 1000), double(0, 1000)).map(([min, width]) => ({ min, max: min + width }));

/** Twice the rounding step of doubles around `x` (at least 1): the most rounding a sum near it adds. */
const ulp = (x: number) => 2 * Number.EPSILON * Math.max(Math.abs(x), 1);

describe('rubberBand (property)', () => {
  it('is continuous at the bounds', () => {
    fc.assert(
      fc.property(bounds, range, fc.double({ min: 1e-12, max: 1e-3, noNaN: true }), (b, r, past) => {
        // Just past a bound it moves at most as far as the drag did (give or take rounding).
        expect(Math.abs(rubberBand(b.max + past, b, r) - b.max)).toBeLessThanOrEqual(past + ulp(b.max));
        expect(Math.abs(rubberBand(b.min - past, b, r) - b.min)).toBeLessThanOrEqual(past + ulp(b.min));
      }),
      { numRuns: 1000 },
    );
  });

  it('always moves the same way as the drag', () => {
    fc.assert(
      fc.property(bounds, range, value, value, (b, r, v1, v2) => {
        const [low, high] = v1 <= v2 ? [v1, v2] : [v2, v1];
        // Give or take the rounding of the last digit.
        const drawn = rubberBand(high, b, r);
        expect(rubberBand(low, b, r)).toBeLessThanOrEqual(drawn + ulp(drawn));
      }),
      { numRuns: 1000 },
    );
  });

  it('never goes as far as range past a bound', () => {
    fc.assert(
      fc.property(bounds, range, value, (b, r, v) => {
        const drawn = rubberBand(v, b, r);
        expect(drawn).toBeLessThan(b.max + r);
        expect(drawn).toBeGreaterThan(b.min - r);
      }),
      { numRuns: 1000 },
    );
  });

  it('follows the drag within bounds, and never gets ahead of it past them', () => {
    fc.assert(
      fc.property(bounds, range, value, (b, r, v) => {
        const drawn = rubberBand(v, b, r);
        if (v > b.max) {
          expect(drawn).toBeGreaterThanOrEqual(b.max);
          expect(drawn).toBeLessThanOrEqual(v);
        } else if (v < b.min) {
          expect(drawn).toBeLessThanOrEqual(b.min);
          expect(drawn).toBeGreaterThanOrEqual(v);
        } else {
          expect(drawn).toBe(v);
        }
      }),
      { numRuns: 1000 },
    );
  });
});

describe('unRubberBand (internal, property)', () => {
  it('gives back the dragged value that draws the element where it is', () => {
    fc.assert(
      fc.property(bounds, range, double(-3000, 3000), (b, r, v) => {
        // Only drags drawn short of 0.99 · range past a bound can be given back exactly.
        const drawn = rubberBand(v, b, r);
        fc.pre(drawn < b.max + 0.99 * r && drawn > b.min - 0.99 * r);
        expect(rubberBand(unRubberBand(drawn, b, r), b, r)).toBeCloseTo(drawn, 6);
      }),
      { numRuns: 1000 },
    );
  });

  it('counts an element drawn range past a bound or more, as a spring can overshoot, as just short of it', () => {
    const b = { min: 0, max: 100 };
    expect(rubberBand(unRubberBand(100 + 500, b, 200), b, 200)).toBeCloseTo(100 + 198, 6);
    expect(rubberBand(unRubberBand(-500, b, 200), b, 200)).toBeCloseTo(-198, 6);
  });
});
