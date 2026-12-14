import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { describeSetting, toPhysics } from './index.js';

const duration = fc.double({ min: 0.01, max: 10, noNaN: true });
// Bounce is open at both ends: -1 is infinitely overdamped, 1 never stops.
const bounce = fc.double({ min: -0.99, max: 0.99, noNaN: true });

describe('setting conversion (property)', () => {
  it('gives back the same duration and bounce after a round trip through physics', () => {
    fc.assert(
      fc.property(duration, bounce, (d, b) => {
        const back = describeSetting(toPhysics({ duration: d, bounce: b }));
        expect(back.duration).toBeCloseTo(d, 9);
        expect(back.bounce).toBeCloseTo(b, 9);
      }),
      { numRuns: 1000 },
    );
  });

  it('gives back physics that move identically after a round trip through duration and bounce', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 2000, noNaN: true }),
        fc.double({ min: 0.1, max: 200, noNaN: true }),
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        (stiffness, damping, mass) => {
          // Mass is normalized to 1 on the way back; the motion depends only on k/m and c/m.
          const back = toPhysics(describeSetting({ stiffness, damping, mass }));
          const m = back.mass ?? 1;
          expect(back.stiffness / m / (stiffness / mass)).toBeCloseTo(1, 9);
          expect(back.damping / m / (damping / mass)).toBeCloseTo(1, 9);
        },
      ),
      { numRuns: 1000 },
    );
  });
});
