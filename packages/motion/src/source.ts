import type { Loop } from './scheduler.js';

/**
 * Anything with a value and a velocity that the engine can follow: a Spring, and
 * (later) a Derived value. `draw` and `onFrame` read their sources through this.
 */
export interface Source {
  /** The current value, as of the current frame. */
  readonly value: number;
  /** The current velocity in units per second, as of the current frame. */
  readonly velocity: number;
}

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
