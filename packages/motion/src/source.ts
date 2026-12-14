import type { Loop } from './scheduler.js';
import type { Motion } from './spring.js';

/**
 * Anything with a value and a velocity that the engine can follow: a Spring, or
 * a Derived value. `draw` and `onFrame` read their sources through this.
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
 */
export type Samples<S extends Sources<S>> = { [K in keyof S]: Motion };

/** Told, with the loop of the frame, that a source moved (internal). */
export type Watcher = (loop: Loop) => void;

const watchers = /* @__PURE__ */ new WeakMap<Source, Set<Watcher>>();

/**
 * Calls `watcher` every time `source` reports it moved, until the returned function is called
 * (internal). A Source that never reports is simply never redrawn.
 */
export function watch(source: Source, watcher: Watcher): () => void {
  let set = watchers.get(source);
  if (!set) watchers.set(source, (set = new Set()));
  set.add(watcher);
  return () => set.delete(watcher);
}

/**
 * Reports that `source` moved, on `loop`: once per frame while it is moving, and when it jumps
 * (internal). Every engine Source calls this; that is what makes it drawable.
 */
export function moved(source: Source, loop: Loop): void {
  watchers.get(source)?.forEach((watcher) => watcher(loop));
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
