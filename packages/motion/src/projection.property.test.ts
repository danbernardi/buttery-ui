import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { projection } from './index.js';

const position = fc.double({ min: -1e4, max: 1e4, noNaN: true });
const velocity = fc.double({ min: -1e4, max: 1e4, noNaN: true });
const kept = fc.double({ min: 0.9, max: 0.999, noNaN: true });

/**
 * Glides step by step, keeping `kept` of the velocity per millisecond, until it has all but
 * stopped: an independent estimate of where a Coast comes to Rest.
 */
function glide(x: number, v: number, kept: number) {
  const dt = 0.1; // ms
  const perStep = kept ** dt;
  while (Math.abs(v) > 1e-6) {
    // Trapezoidal step: the average of the velocity before and after, over dt.
    const next = v * perStep;
    x += (((v + next) / 2) * dt) / 1000;
    v = next;
  }
  return x;
}

describe('projection (property)', () => {
  it('is where a velocity decaying at the given rate comes to Rest', () => {
    fc.assert(
      fc.property(position, fc.double({ min: -2000, max: 2000, noNaN: true }), fc.double({ min: 0.98, max: 0.998, noNaN: true }), (x, v, k) => {
        expect(projection(x, v, k)).toBeCloseTo(glide(x, v, k), 3);
      }),
      { numRuns: 30 },
    );
  });

  it('grows with velocity and with how slippery the surface is', () => {
    fc.assert(
      fc.property(position, velocity, velocity, kept, kept, (x, v1, v2, k1, k2) => {
        const [slow, fast] = v1 <= v2 ? [v1, v2] : [v2, v1];
        expect(projection(x, slow, k1)).toBeLessThanOrEqual(projection(x, fast, k1));
        const [firmer, slipperier] = k1 <= k2 ? [k1, k2] : [k2, k1];
        expect(Math.abs(projection(x, v1, firmer) - x)).toBeLessThanOrEqual(Math.abs(projection(x, v1, slipperier) - x) + 1e-9);
      }),
      { numRuns: 1000 },
    );
  });
});
