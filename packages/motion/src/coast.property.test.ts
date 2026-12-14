import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createTestScheduler, projection, spring, type Deceleration } from './index.js';

const position = fc.double({ min: -1000, max: 1000, noNaN: true });
const velocity = fc.double({ min: -5000, max: 5000, noNaN: true });
const deceleration: fc.Arbitrary<Deceleration> = fc.oneof(
  fc.constantFrom('slippery', 'firm', 'sticky'),
  fc.double({ min: 0.9, max: 0.999, noNaN: true }),
);
const setting = fc.constantFrom('snappy', 'smooth', 'bouncy', 'gentle' as const);

/** Runs frames until nothing is animating, returning how many ran. */
function settle(scheduler: ReturnType<typeof createTestScheduler>) {
  let frames = 0;
  for (; frames < 10_000 && scheduler.pendingFrames > 0; frames++) scheduler.frame();
  return frames;
}

/** Expects `a` and `b` equal to within a rounding error of numbers of size `scale`. */
function near(a: number, b: number, scale: number) {
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, scale));
}

describe('Coast (property)', () => {
  it('comes to Rest exactly at its Projection, for any velocity and deceleration', () => {
    fc.assert(
      fc.property(position, velocity, deceleration, (from, v, d) => {
        const scheduler = createTestScheduler();
        const s = spring(from, 'smooth', { scheduler });
        s.coast({ velocity: v, deceleration: d });
        expect(settle(scheduler)).toBeLessThan(10_000);
        expect(s.value).toBe(projection(from, v, d));
        expect(s.velocity).toBe(0);
      }),
    );
  });

  it('keeps position and velocity continuous when it starts on a moving Spring, and when interrupted', () => {
    fc.assert(
      fc.property(
        setting,
        position,
        position,
        fc.double({ min: 0, max: 1000, noNaN: true }),
        fc.double({ min: 0, max: 1000, noNaN: true }),
        deceleration,
        position,
        (preset, from, first, coastAt, interruptAt, d, next) => {
          const scheduler = createTestScheduler();
          const s = spring(from, preset, { scheduler });
          s.setTarget(first);
          scheduler.advance(coastAt);

          let before = { value: s.value, velocity: s.velocity };
          s.coast({ deceleration: d });
          const scale = Math.max(Math.abs(from), Math.abs(first), Math.abs(before.velocity));
          near(s.value, before.value, scale);
          near(s.velocity, before.velocity, scale);

          scheduler.advance(interruptAt);
          before = { value: s.value, velocity: s.velocity };
          s.setTarget(next);
          near(s.value, before.value, scale);
          near(s.velocity, before.velocity, scale);
        },
      ),
    );
  });

  it('comes to Rest within its bounds, crossing a bound with continuous velocity', () => {
    fc.assert(
      fc.property(
        setting,
        fc.double({ min: 0, max: 100, noNaN: true }),
        velocity,
        deceleration,
        fc.double({ min: 0, max: 100, noNaN: true }),
        (preset, from, v, d, width) => {
          const scheduler = createTestScheduler();
          const s = spring(from, preset, { scheduler });
          const bounds = { min: 0, max: 100 + width };
          s.coast({ velocity: v, deceleration: d, bounds });
          // Where it will stop: the Projection, clamped to the bounds.
          const stop = s.target;
          // Probe the crossing in steps of a tenth of a millisecond: no velocity jump between them
          // larger than the spring's pull over such a step allows.
          let last = s.velocity;
          for (let i = 0; i < 20_000 && scheduler.pendingFrames > 0; i++) {
            scheduler.frame(0.1);
            expect(Math.abs(s.velocity - last)).toBeLessThanOrEqual(Math.abs(last) * 0.05 + 50);
            last = s.velocity;
          }
          settle(scheduler);
          expect(s.value).toBe(stop);
        },
      ),
      { numRuns: 50 },
    );
  });
});
