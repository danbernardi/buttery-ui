import type { Loop } from './scheduler.js';
import { watch, type Source } from './source.js';

/** The value and velocity of one source, as of the frame being drawn. */
export interface Sample {
  /** The source's value. */
  value: number;
  /** The source's velocity, in units per second. */
  velocity: number;
}

/**
 * Named sources to draw from, such as `{ x, y }`: an object (or interface) whose every property
 * is a {@link Source}, i.e. a Spring (and, later, a Derived value).
 */
export type Sources<S> = { [K in keyof S]: Source };

/** The {@link Sample} of every source, under the same names as the sources. */
export type Samples<S extends Sources<S>> = { [K in keyof S]: Sample };

/**
 * Inline styles to write, by property name: camelCase (`backgroundColor`) or a CSS custom
 * property (`--progress`). Numbers are written as they are, with no unit added. A property
 * that is `undefined` (or missing) is not set, and is removed if it was set before.
 */
export type Style = Record<string, string | number | undefined>;

/**
 * Anything with an inline style, such as an `HTMLElement` or `SVGElement`.
 * The core needs no DOM types, so this is the only part of an element it uses.
 */
export interface Drawable {
  /** The element's inline style. */
  readonly style: {
    /** Sets one property by its CSS name; `''` removes it. */
    setProperty(property: string, value: string): void;
  };
}

/** Stops drawing and releases every subscription. Calling it again does nothing. */
export type Dispose = () => void;

/**
 * Calls `fn` with the value and velocity of every source: once at once, then once per frame
 * in which any of them moved, however many did. The escape hatch for what {@link draw} doesn't
 * cover: canvas, SVG attributes, anything else. Nothing runs while every source is at Rest.
 *
 * @returns A function that stops the callbacks and releases every subscription.
 *
 * @example
 * const stop = onFrame({ x, y }, ({ x, y }) => {
 *   context.clearRect(0, 0, width, height);
 *   context.fillRect(x.value, y.value, 10, 10);
 * });
 */
export function onFrame<S extends Sources<S>>(sources: S, fn: (samples: Samples<S>) => void): Dispose {
  let live = true;
  const run = () => {
    const samples = {} as Samples<S>;
    for (const key in sources) samples[key] = { value: sources[key].value, velocity: sources[key].velocity };
    fn(samples);
  };
  // One job per frame, however many sources moved: the loop holds each job once, and a job
  // started during a frame runs after the Springs that started it, in that same frame.
  const job = () => {
    if (live) run();
    return false;
  };
  const unwatch: (() => void)[] = [];
  for (const key in sources) unwatch.push(watch(sources[key], (loop: Loop) => loop.start(job)));
  run();
  return () => {
    live = false;
    unwatch.forEach((stop) => stop());
  };
}

/**
 * Connects an element to its sources: `fn` turns their values and velocities into a style
 * object, and the engine writes it to the element's inline style, at once and then at most
 * once per frame however many sources moved, outside any framework's render cycle. Only the
 * properties that changed since the last write are written; one `fn` no longer returns is removed.
 *
 * @param element - The element to write to.
 * @param sources - The Springs (later also Derived values) to draw from, by name.
 * @param fn - Returns the element's styles from each source's {@link Sample}.
 * @returns A function that stops drawing and releases every subscription.
 *
 * @example
 * const stop = draw(card, { x, scale }, ({ x, scale }) => ({
 *   transform: `translateX(${x.value}px) scale(${scale.value})`,
 *   '--speed': Math.abs(x.velocity),
 * }));
 */
export function draw<S extends Sources<S>>(element: Drawable, sources: S, fn: (samples: Samples<S>) => Style): Dispose {
  let last: Record<string, string> = {};
  // Custom properties keep their name; camelCase ones become CSS names (backgroundColor → background-color).
  const write = (name: string, value: string) =>
    element.style.setProperty(name.startsWith('--') ? name : name.replace(/[A-Z]/g, '-$&').toLowerCase(), value);
  return onFrame(sources, (samples) => {
    const next: Record<string, string> = {};
    const style = fn(samples);
    for (const name in style) if (style[name] !== undefined) next[name] = String(style[name]);
    // A property no longer returned is written as '', which removes it.
    for (const name in last) if (!(name in next)) write(name, '');
    for (const name in next) if (last[name] !== next[name]) write(name, next[name]);
    last = next;
  });
}
