import { isReducedMotion } from './reduced.js';
import type { Loop } from './scheduler.js';
import { moved, sample, watchAll, watchers, type Samples, type Source, type Sources, type Watchable } from './source.js';

/**
 * A value computed from the value and velocity of one or more sources (Springs or other
 * Derived values), made with {@link derive}. It is itself a {@link Source}: pass it to `draw`,
 * `onFrame` or another `derive` like any Spring.
 */
export interface Derived extends Source {
  /** The current value: what `fn` returns for the sources as of the current frame. */
  readonly value: number;
  /**
   * How fast the value changes, in units per second: measured between the last two frames it
   * was computed in, and 0 while every source is still (and before it has moved twice).
   */
  readonly velocity: number;
  /**
   * Stops following the sources and releases every subscription: the value no longer changes,
   * and nothing drawn from it is redrawn. Needed only when the sources outlive it. Calling it
   * again does nothing.
   */
  dispose(): void;
}

/**
 * Derives a value from the value and velocity of one or more sources: Springs, other Derived
 * values, any {@link Source}. `fn` runs lazily, when the value or velocity is read, and at most
 * once per frame in which a source moved; in a frame where no source moved, nothing runs (except
 * once when Reduced motion turns on or off, so an `fn` that checks {@link isReducedMotion} is
 * current at once). `fn` should be pure: it only turns numbers into a number.
 *
 * Only Springs and Derived values report that they moved, and so cause a recompute and a redraw.
 * A Source of your own is accepted, but it is read again only when one of those beside it moves:
 * a value derived from your own Sources alone keeps its first result. To have a number of your own
 * followed, put it in a Spring and `jump()` it.
 *
 * The {@link Samples} passed to `fn` are only valid during that call: don't keep the objects.
 *
 * A small composition helper, not a reactive framework: it follows exactly the sources it is
 * given, by name, like `draw`.
 *
 * @param sources - The sources to derive from, by name, such as `{ x, y }`.
 * @param fn - Returns the value from each source's value and velocity, under the same names.
 * @returns A {@link Derived} value, drawable like a Spring.
 *
 * @example
 * const distance = derive({ x, y }, ({ x, y }) => Math.hypot(x.value, y.value));
 * const fade = derive({ distance }, ({ distance }) => 1 - Math.min(distance.value / 400, 1));
 * draw(card, { fade }, ({ fade }) => ({ opacity: fade.value }));
 */
export function derive<S extends Sources<S>>(sources: S, fn: (samples: Samples<S>) => number): Derived {
  let value = 0;
  let velocity = 0;
  let stale = true;
  // Whether Reduced motion was in effect when `value` was computed.
  let reduced: boolean | undefined;
  let loop: Loop | undefined;
  // The frame time `value` was computed at, and the value and frame time computed before that.
  let computedAt: number | undefined;
  let previousValue = 0;
  let previousAt: number | undefined;

  const read = () => {
    // Also recomputed when Reduced motion turned on or off, so an `fn` that checks it (as every
    // Effect does) is current the moment it changes, even while its sources are still.
    if (!stale && reduced === isReducedMotion()) return;
    stale = false;
    reduced = isReducedMotion();
    const time = loop?.time();
    if (time !== computedAt) {
      previousValue = value;
      previousAt = computedAt;
      computedAt = time;
    }
    const samples = sample(sources);
    let still = true;
    for (const key in samples) if (samples[key].velocity !== 0) still = false;
    value = fn(samples);
    velocity = still || previousAt === undefined ? 0 : ((value - previousValue) / (time! - previousAt)) * 1000;
  };

  // Watching starts now; `self` is only told on later frames, once it exists.
  const unwatch = watchAll(sources, (on) => {
    // Only marked: the value is computed when read, once however many sources moved.
    loop = on;
    stale = true;
    moved(self, on);
  });
  const self: Derived & Watchable = {
    [watchers]: undefined,
    get value() {
      read();
      return value;
    },
    get velocity() {
      read();
      return velocity;
    },
    dispose() {
      // Computed once more, so it keeps the value it had when it stopped.
      read();
      unwatch();
    },
  };
  return self;
}
