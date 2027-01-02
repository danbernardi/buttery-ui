import { isReducedMotion } from './reduced.js';
import type { Loop } from './scheduler.js';
import { allAtRest, moved, sample, watchAll, watchers, type Samples, type Source, type Sources, type Watchable } from './source.js';

/**
 * A value computed from the value and velocity of one or more sources (Springs or other
 * Derived values), made with {@link derive}. It is itself a {@link Source}: pass it to `draw`,
 * `onFrame` or another `derive` like any Spring.
 */
export interface Derived extends Source {
  /** The current value: what `fn` returns for the sources as of the current frame. */
  readonly value: number;
  /**
   * How fast the value changes, in units per second: its average since the frame it was last
   * computed in, so over one frame when it is drawn or read every frame. Time at Rest doesn't
   * count: in the first frame of a move, it is the average since the move started, however long
   * the Rest before it was. 0 while every source is still, and on the first read of a Derived
   * value made while a source was moving.
   */
  readonly velocity: number;
  /**
   * Stops following the sources and releases every subscription: the value and velocity stay as
   * they are now, even when Reduced motion turns on or off, `fn` is not called again, and
   * nothing drawn from it is redrawn. Needed only when the sources outlive it. Calling it
   * again does nothing. If `fn` throws in that last computation, so does this call, once it is
   * disposed: it keeps the last value `fn` returned.
   */
  dispose(): void;
}

/**
 * Derives a value from the value and velocity of one or more sources: Springs, other Derived
 * values, any {@link Source}. `fn` runs lazily, when the value or velocity is read, and at most
 * once per frame in which a source moved; in a frame where no source moved, nothing runs. Two
 * exceptions: it runs again when Reduced motion turns on or off, so an `fn` that checks
 * {@link isReducedMotion} is current at once, and it runs without being read when every source is
 * at Rest (when made, and when they come to Rest or Jump), so the velocity of the next move is
 * measured from there. `fn` should be pure: it only turns numbers into a number. If it throws,
 * every read throws until it succeeds.
 *
 * Only Springs and Derived values report that they moved, and so cause a recompute and a redraw.
 * A Source of your own is accepted, but it can't report a move: count on it being read again only
 * when one of those beside it moves. A value derived from your own Sources alone doesn't follow
 * them. To have a number of your own followed, put it in a Spring and `jump()` it.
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
  // Whether every source was at Rest when `value` was computed.
  let rested = false;
  // Whether Reduced motion was in effect when `value` was computed.
  let reduced: boolean | undefined;
  let disposed = false;
  let loop: Loop | undefined;
  // The frame time `value` was computed at, and the value and frame time computed before that.
  let computedAt: number | undefined;
  let previousValue = 0;
  let previousAt: number | undefined;
  // When the sources started to move again after `value` was computed: the start of that frame.
  let movedFrom: number | undefined;

  const read = () => {
    if (disposed) return;
    // A move that started since has given a source its velocity already, before its first frame.
    if (rested && !stale && !allAtRest(sources)) {
      stale = true;
      movedFrom = loop?.time();
    }
    // Also recomputed when Reduced motion turned on or off, so an `fn` that checks it (as every
    // Effect does) is current the moment it changes, even while its sources are still.
    if (!stale && reduced === isReducedMotion()) return;
    // `fn` comes first: if it throws, nothing below has changed, so the next read tries again.
    const samples = sample(sources);
    const next = fn(samples);
    stale = false;
    rested = allAtRest(sources);
    reduced = isReducedMotion();
    const time = loop?.time();
    if (time !== computedAt) {
      previousValue = value;
      // `value` held until the sources moved again, so a Rest in between doesn't count.
      previousAt = computedAt === undefined || movedFrom! > computedAt ? movedFrom : computedAt;
      computedAt = time;
    }
    let still = true;
    for (const key in samples) if (samples[key].velocity !== 0) still = false;
    value = next;
    if (still) {
      // The next move is measured from here, which leaves out a Jump that led here.
      previousValue = value;
      previousAt = time;
    }
    // No time has passed in a first frame stamped no later than the start of the move.
    const elapsed = previousAt === undefined ? 0 : time! - previousAt;
    velocity = elapsed === 0 ? 0 : ((value - previousValue) / elapsed) * 1000;
  };

  // Computes the value while every source is at Rest, so the value the next move starts from is
  // known even if nobody reads it before then.
  const readAtRest = () => {
    if (!allAtRest(sources)) return;
    try {
      read();
    } catch {
      // Nobody asked for the value yet: whoever reads it gets the error.
    }
  };

  // Watching starts now; `self` is only told on later frames, once it exists.
  const unwatch = watchAll(sources, (on) => {
    // Only marked while they move: the value is computed when read, once however many moved.
    loop = on;
    if (!stale) movedFrom = on.frameStart();
    stale = true;
    readAtRest();
    moved(self, on);
  });
  readAtRest();
  const self: Derived & Watchable = {
    [watchers]: undefined,
    get atRest() {
      return disposed || allAtRest(sources);
    },
    get value() {
      read();
      return value;
    },
    get velocity() {
      read();
      return velocity;
    },
    dispose() {
      try {
        // Computed once more, so it keeps the value it had when it stopped.
        read();
      } finally {
        disposed = true;
        unwatch();
      }
    },
  };
  return self;
}
