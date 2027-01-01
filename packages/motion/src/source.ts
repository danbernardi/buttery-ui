import type { Loop } from './scheduler.js';
import type { Motion } from './spring.js';

/**
 * Anything with a value and a velocity that the engine can follow: a Spring, or
 * a Derived value. `draw` and `onFrame` read their sources through this.
 *
 * Only Springs and Derived values report that they moved. An object of your own with this shape
 * never causes a redraw: it is read only when a Spring or Derived value beside it moves.
 */
export interface Source {
  /** The current value, as of the current frame. */
  readonly value: number;
  /** The current velocity in units per second, as of the current frame. */
  readonly velocity: number;
}

/**
 * Named sources to draw from, such as `{ x, y }`: an object (or interface) whose every property
 * is a {@link Source}, such as a Spring or a Derived value.
 */
export type Sources<S> = { [K in keyof S]: Source };

/**
 * The value and velocity ({@link Motion}) of every source as of the frame being drawn, under
 * the same names as the sources.
 *
 * Only valid during the call it is passed to: a later version may reuse these objects from frame
 * to frame. To keep a value, copy the number out (`const last = x.value`), not the object.
 */
export type Samples<S extends Sources<S>> = { [K in keyof S]: Motion };

/** Told, with the loop of the frame, that a source moved (internal). */
export type Watcher = (loop: Loop) => void;

/** Where an engine source keeps its watchers (internal). */
export const watchers: unique symbol = /* @__PURE__ */ Symbol('watchers');

/**
 * A Source the engine reports moves for (internal): a Spring or a Derived value. It keeps its
 * own watchers, created on first watch, so reporting a move looks nothing up, and costs nothing
 * while no one watches.
 */
export interface Watchable extends Source {
  /** Whether it is at Rest: a Spring that is, or a Derived value whose every source is. */
  readonly atRest: boolean;
  [watchers]: Set<Watcher> | undefined;
}

/**
 * Calls `watcher` every time `source` reports it moved, until the returned function is called
 * (internal). A Source that never reports, such as one of your own, is simply never redrawn.
 */
export function watch(source: Source, watcher: Watcher): () => void {
  if (!(watchers in source)) return () => {};
  const set = ((source as Watchable)[watchers] ??= new Set());
  set.add(watcher);
  return () => set.delete(watcher);
}

/**
 * Reports that `source` moved, on `loop`: once per frame while it is moving, and when it jumps
 * (internal). Every engine Source calls this; that is what makes it drawable.
 */
export function moved(source: Watchable, loop: Loop): void {
  source[watchers]?.forEach((watcher) => watcher(loop));
}

/**
 * Whether every source is at Rest (internal). Asks no Derived value for its velocity, which would
 * compute it. A Source of your own counts as at Rest while its velocity is 0.
 */
export function allAtRest<S extends Sources<S>>(sources: S): boolean {
  for (const key in sources) {
    const source: Source & Partial<Watchable> = sources[key];
    if (!(source.atRest ?? source.velocity === 0)) return false;
  }
  return true;
}

/** Reads the value and velocity of every source, as of the current frame (internal). */
export function sample<S extends Sources<S>>(sources: S): Samples<S> {
  const samples = {} as Samples<S>;
  for (const key in sources) samples[key] = { value: sources[key].value, velocity: sources[key].velocity };
  return samples;
}

/**
 * Calls `watcher` every time any of `sources` reports it moved, until the returned function is
 * called (internal).
 */
export function watchAll<S extends Sources<S>>(sources: S, watcher: Watcher): () => void {
  const unwatch: (() => void)[] = [];
  for (const key in sources) unwatch.push(watch(sources[key], watcher));
  return () => unwatch.forEach((stop) => stop());
}
