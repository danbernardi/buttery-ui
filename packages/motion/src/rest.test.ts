import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createTestScheduler, group, spring, type SpringOptions, type SpringSetting } from './index.js';

interface Frame {
  time: number;
  value: number;
}

/** Runs frames until the Spring is at Rest, recording where it was drawn in each one. */
function record(start: (scheduler: ReturnType<typeof createTestScheduler>) => { readonly value: number }) {
  const scheduler = createTestScheduler();
  const s = start(scheduler);
  const frames: Frame[] = [];
  for (let i = 0; i < 10_000 && scheduler.pendingFrames > 0; i++) {
    scheduler.frame();
    frames.push({ time: scheduler.time, value: s.value });
  }
  expect(scheduler.pendingFrames).toBe(0);
  return frames;
}

/**
 * Checks that the Spring came to Rest when it visibly stopped: not before it was within
 * `visible` of its Target (no visible jump onto it), and not long after (no wasted frames:
 * within `within` ms).
 */
function expectRestWhenVisiblyStopped(frames: Frame[], target: number, visible: number, within = 150) {
  const rest = frames[frames.length - 1];
  const beforeRest = frames[frames.length - 2];
  expect(rest.value).toBe(target);
  // The settle onto the Target is too small to see.
  expect(Math.abs(beforeRest.value - target)).toBeLessThan(visible);
  // It stopped soon after it was last seen moving: the last frame it was visibly off its Target.
  let lastVisible = -1;
  frames.forEach((f, i) => {
    if (Math.abs(f.value - target) >= visible) lastVisible = i;
  });
  const stillFrom = frames[lastVisible + 1].time;
  expect(rest.time - stillFrom).toBeLessThan(within);
}

const moves: [string, number, number][] = [
  ['pixels, 0 → 500', 0, 500],
  ['pixels, 1200 → 1180', 1200, 1180],
  ['progress, 0 → 1', 0, 1],
  ['a tiny value, 0 → 0.01', 0, 0.01],
];

describe('Rest, by default', () => {
  it.each(moves)('comes when the motion visibly stops, whatever the scale: %s', (_, from, to) => {
    // "Visibly stopped": within 1/500 of the distance travelled, i.e. 1px on a 500px move.
    for (const setting of ['snappy', 'smooth', 'bouncy', 'gentle'] as const) {
      const frames = record((scheduler) => {
        const s = spring(from, setting, { scheduler });
        s.setTarget(to);
        return s;
      });
      expectRestWhenVisiblyStopped(frames, to, Math.abs(to - from) / 500);
    }
  });

  it('is relative to the latest Retarget, not the first move', () => {
    const frames = record((scheduler) => {
      const s = spring(0, 'smooth', { scheduler });
      s.setTarget(1000);
      scheduler.advance(400);
      s.setTarget(1010);
      return s;
    });
    // The second leg is short, but it starts with momentum: it overshoots by far more than 10px.
    const peak = Math.max(...frames.map((f) => f.value));
    expectRestWhenVisiblyStopped(frames, 1010, (peak - 1000) / 500);
  });

  it('takes a handed-off velocity into account when the Target does not change', () => {
    const frames = record((scheduler) => {
      const s = spring(0, 'smooth', { scheduler });
      s.setTarget(0, { velocity: 2000 });
      return s;
    });
    // A flick of a pixel value: it coasts tens of pixels and back. Visibly stopped is within half a pixel.
    expect(Math.max(...frames.map((f) => f.value))).toBeGreaterThan(20);
    // Its momentum sets the scale: counting only the distance (zero) it would take over a second.
    expectRestWhenVisiblyStopped(frames, 0, 0.5, 300);
  });
});

describe('Rest thresholds, set explicitly', () => {
  const run = (options: Omit<SpringOptions, 'scheduler'>, setting: SpringSetting = 'snappy') =>
    record((scheduler) => {
      const s = spring(0, setting, { scheduler, ...options });
      s.setTarget(100);
      return s;
    });

  it('override the relative distance', () => {
    const coarse = run({ restDistance: 5 });
    const beforeRest = coarse[coarse.length - 2];
    // It settles from visibly far away, as asked, but never from further than the threshold.
    expect(100 - beforeRest.value).toBeGreaterThan(1);
    expect(100 - beforeRest.value).toBeLessThan(5);

    const fine = run({ restDistance: 1e-6 });
    expect(fine.length).toBeGreaterThan(run({}).length + 10);
  });

  it('override the speed', () => {
    // With any speed allowed, it rests in the first frame within 50 of its Target, even mid-flight.
    const frames = run({ restDistance: 50, restSpeed: Infinity });
    expect(frames.slice(0, -1).every((f) => 100 - f.value >= 50)).toBe(true);
    expect(frames[frames.length - 1].value).toBe(100);
    // With the default speed threshold, it is still moving too fast there to count as stopped.
    expect(run({ restDistance: 50 }).length).toBeGreaterThan(frames.length);
  });
});

describe('Rest (property)', () => {
  it('is reached, exactly at the Target, by every damped spring with the default thresholds', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 2, noNaN: true }),
        fc.double({ min: -0.5, max: 0.9, noNaN: true }),
        fc.double({ min: -1e4, max: 1e4, noNaN: true }),
        fc.double({ min: -1e4, max: 1e4, noNaN: true }),
        fc.double({ min: -1e4, max: 1e4, noNaN: true }),
        (duration, bounce, from, to, velocity) => {
          const scheduler = createTestScheduler();
          const s = spring(from, { duration, bounce }, { scheduler });
          s.setTarget(to, { velocity });
          // Generous: even the slowest spring here settles in well under a minute.
          for (let i = 0; i < 3600 && scheduler.pendingFrames > 0; i++) scheduler.frame();
          expect(scheduler.pendingFrames).toBe(0);
          expect(s.value).toBe(to);
          expect(s.velocity).toBe(0);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('atRest', () => {
  it('reads whether a Spring is at Rest: false from when it starts moving until its rest event', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, 'snappy', { scheduler });
    expect(x.atRest).toBe(true);
    void x.setTarget(100);
    expect(x.atRest).toBe(false);
    const atRestOnRest: boolean[] = [];
    x.on('rest', () => atRestOnRest.push(x.atRest));
    scheduler.advance(5000);
    expect(atRestOnRest).toEqual([true]);
  });

  it('is true at once after a Jump, and false through a Coast until it stops', () => {
    const scheduler = createTestScheduler();
    const x = spring(0, 'snappy', { scheduler });
    void x.setTarget(100);
    x.jump(40);
    expect(x.atRest).toBe(true);
    void x.coast({ velocity: 500 });
    expect(x.atRest).toBe(false);
    scheduler.advance(5000);
    expect(x.atRest).toBe(true);
    expect(x.value).not.toBe(40);
  });

  it('reads whether a whole Group is at Rest: only once every member is', () => {
    const scheduler = createTestScheduler();
    const box = group({ x: 0, y: 0 }, 'snappy', { scheduler });
    expect(box.atRest).toBe(true);
    void box.springs.x.setTarget(10);
    void box.springs.y.setTarget(1000);
    expect(box.atRest).toBe(false);
    scheduler.advance(5000);
    expect(box.atRest).toBe(true);
  });
});
