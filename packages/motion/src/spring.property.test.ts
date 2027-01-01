import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestScheduler, setReducedMotion, spring } from './index.js';

const setting = fc.record({
  stiffness: fc.double({ min: 1, max: 2000, noNaN: true }),
  damping: fc.double({ min: 0.1, max: 200, noNaN: true }),
  mass: fc.double({ min: 0.1, max: 10, noNaN: true }),
});
const position = fc.double({ min: -1000, max: 1000, noNaN: true });
const velocity = fc.double({ min: -5000, max: 5000, noNaN: true });

/** Seconds of virtual time in one tiny probe frame. */
const PROBE_MS = 1e-3;
/** Distance from the Target at which these Springs may come to Rest (set explicitly below). */
const REST_DELTA = 0.001;

describe('Retarget (property)', () => {
  it('keeps position and velocity continuous at any time, for any setting and Targets', () => {
    fc.assert(
      fc.property(
        setting,
        position,
        position,
        position,
        fc.double({ min: 1, max: 1500, noNaN: true }),
        fc.option(velocity, { nil: undefined }),
        ({ stiffness, damping, mass }, initial, first, second, retargetAt, handoff) => {
          const scheduler = createTestScheduler();
          const s = spring(initial, { stiffness, damping, mass }, { scheduler, restDistance: REST_DELTA });
          s.setTarget(first);
          scheduler.advance(retargetAt);

          const before = { value: s.value, velocity: s.velocity };
          s.setTarget(second, handoff === undefined ? {} : { velocity: handoff });
          const after = { value: s.value, velocity: s.velocity };

          const scale = Math.max(1, Math.abs(initial), Math.abs(first), Math.abs(second));
          // No jump in position, and no jump in velocity unless one was handed off.
          expect(Math.abs(after.value - before.value)).toBeLessThanOrEqual(1e-9 * scale);
          const v = handoff ?? before.velocity;
          expect(Math.abs(after.velocity - v)).toBeLessThanOrEqual(1e-9 * Math.max(scale, Math.abs(v)));

          // And the new curve leaves from there: one tiny frame later it has moved by about
          // velocity × time, within what the spring's largest possible acceleration allows.
          scheduler.frame(PROBE_MS);
          const dt = PROBE_MS / 1000;
          const accel = (stiffness * Math.abs(after.value - second) + damping * Math.abs(after.velocity)) / mass;
          const moved = s.value - after.value;
          const slack = 1e-9 * Math.max(scale, Math.abs(v));
          if (scheduler.pendingFrames === 0) {
            // It came to Rest in that frame: the only jump allowed is the settle onto the Target.
            expect(s.value).toBe(second);
            expect(Math.abs(moved)).toBeLessThan(REST_DELTA + Math.abs(after.velocity * dt) + slack);
            return;
          }
          expect(Math.abs(moved - after.velocity * dt)).toBeLessThanOrEqual(accel * dt * dt + slack);
          expect(Math.abs(s.velocity - after.velocity)).toBeLessThanOrEqual(2 * accel * dt + slack);
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('changing the setting mid-flight (property)', () => {
  it('keeps position and velocity continuous, then follows the new physics', () => {
    fc.assert(
      fc.property(
        setting,
        setting,
        position,
        position,
        fc.double({ min: 0, max: 1500, noNaN: true }),
        (first, second, initial, target, changeAt) => {
          const scheduler = createTestScheduler();
          // A setting change is not a new move: the Spring keeps the Rest thresholds of its move.
          // Both Springs here get the same ones, so they come to Rest under the same rule.
          const s = spring(initial, first, { scheduler, restDistance: REST_DELTA });
          s.setTarget(target);
          scheduler.advance(changeAt);

          const before = { value: s.value, velocity: s.velocity };
          s.setSetting(second);
          const after = { value: s.value, velocity: s.velocity };
          const scale = Math.max(1, Math.abs(initial), Math.abs(target), Math.abs(before.velocity));
          expect(Math.abs(after.value - before.value)).toBeLessThanOrEqual(1e-9 * scale);
          expect(Math.abs(after.velocity - before.velocity)).toBeLessThanOrEqual(1e-9 * scale);
          expect(s.target).toBe(target);

          // It continues exactly as a Spring with the new setting, handed the same state, would.
          const reference = createTestScheduler();
          const r = spring(after.value, second, { scheduler: reference, restDistance: REST_DELTA });
          r.setTarget(target, { velocity: after.velocity });
          scheduler.advance(50);
          reference.advance(50);
          // (Unless one of them settled onto its Target in that frame and the other did not yet,
          // their curves differing by rounding right at the threshold.)
          const settled = (s.velocity === 0) !== (r.velocity === 0);
          expect(Math.abs(s.value - r.value)).toBeLessThanOrEqual(settled ? REST_DELTA : 1e-9 * scale);
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('Shift (property)', () => {
  it('keeps velocity exactly and moves position and Target by the same amount, now and later', () => {
    fc.assert(
      fc.property(
        setting,
        position,
        position,
        fc.double({ min: 0, max: 1500, noNaN: true }),
        fc.double({ min: -1000, max: 1000, noNaN: true }),
        ({ stiffness, damping, mass }, initial, target, shiftAt, delta) => {
          // Two identical Springs; one is Shifted, the other is its unshifted twin.
          const scheduler = createTestScheduler();
          const shifted = spring(initial, { stiffness, damping, mass }, { scheduler });
          const twin = spring(initial, { stiffness, damping, mass }, { scheduler });
          shifted.setTarget(target);
          twin.setTarget(target);
          scheduler.advance(shiftAt);

          shifted.shift(delta);
          const scale = Math.max(1, Math.abs(initial), Math.abs(target), Math.abs(delta));
          const check = () => {
            expect(shifted.velocity).toBe(twin.velocity);
            expect(Math.abs(shifted.value - (twin.value + delta))).toBeLessThanOrEqual(1e-12 * scale);
            expect(Math.abs(shifted.target - (twin.target + delta))).toBeLessThanOrEqual(1e-12 * scale);
          };
          check();
          for (const ms of [1, 16, 100, 1000]) {
            scheduler.advance(ms);
            check();
          }
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('Reduced motion (property)', () => {
  afterEach(() => setReducedMotion('system'));

  it('never crosses the Target, for any distance, velocity and frame length, and comes to Rest', () => {
    setReducedMotion(true);
    const fast = fc.double({ min: -50_000, max: 50_000, noNaN: true });
    fc.assert(
      fc.property(
        position,
        position,
        position,
        fast,
        fast,
        fc.double({ min: 0, max: 300, noNaN: true }),
        fc.double({ min: 1, max: 100, noNaN: true }),
        (initial, first, second, v1, v2, retargetAt, frameMs) => {
          const scheduler = createTestScheduler();
          const s = spring(initial, 'bouncy', { scheduler });
          /** Checks that `s` stays on the side of `target` it is on now for the next `ms`. */
          const staysOnItsSide = (target: number, ms: number) => {
            const side = Math.sign(s.value - target);
            for (let t = 0; t < ms && scheduler.pendingFrames > 0; t += frameMs) {
              scheduler.frame(frameMs);
              const past = side === 0 ? Math.abs(s.value - target) : -side * (s.value - target);
              expect(past).toBeLessThanOrEqual(1e-9);
            }
          };
          s.setTarget(first, { velocity: v1 });
          staysOnItsSide(first, retargetAt);
          s.setTarget(second, { velocity: v2 });
          staysOnItsSide(second, 10_000);
          expect(s.atRest).toBe(true);
          expect(s.value).toBe(second);
        },
      ),
      { numRuns: 500 },
    );
  });
});
