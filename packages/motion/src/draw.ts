import type { Redraw } from './scheduler.js';
import { sample, watchAll, type Samples, type Sources } from './source.js';

export type { Samples, Sources };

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
  // One run per frame, however many sources moved: the loop queues the job once, and runs it
  // after the Springs that moved it, in that same frame.
  const job: Redraw = {
    queued: false,
    run: () => {
      if (live) fn(sample(sources));
    },
  };
  const unwatch = watchAll(sources, (loop) => loop.redraw(job));
  fn(sample(sources));
  return () => {
    live = false;
    unwatch();
  };
}

// CSS name of each property name seen so far, shared by every draw(): the conversion runs once
// per name, not on every write. The set of names an app uses is small and fixed by its code.
const cssNames = new Map<string, string>();

/** Custom properties keep their name; camelCase ones become CSS names (backgroundColor → background-color). */
function cssName(name: string): string {
  let css = cssNames.get(name);
  if (css === undefined) {
    css = name.startsWith('--') ? name : name.replace(/[A-Z]/g, '-$&').toLowerCase();
    cssNames.set(name, css);
  }
  return css;
}

/** A property's value as `fn` last returned it, and the string written for it (none yet when new). */
interface Written {
  value: string | number;
  text: string | undefined;
}

/**
 * Connects an element to its sources: `fn` turns their values and velocities into a style
 * object, and the engine writes it to the element's inline style, at once and then at most
 * once per frame however many sources moved, outside any framework's render cycle. Only the
 * properties that changed since the last write are written; one `fn` no longer returns is removed.
 *
 * A CSS animation or transition on the individual `scale`, `translate` or `rotate` properties
 * combines with a `transform` it writes: the browser applies `translate`, `rotate`, then
 * `scale`, then `transform`, all about the same `transform-origin`. So an animated `scale`
 * also scales a `translate()` written here.
 *
 * @param element - The element to write to.
 * @param sources - The Springs and Derived values to draw from, by name.
 * @param fn - Returns the element's styles from each source's {@link Motion}.
 * @returns A function that stops drawing and releases every subscription.
 *
 * @example
 * const stop = draw(card, { x, scale }, ({ x, scale }) => ({
 *   transform: `translateX(${x.value}px) scale(${scale.value})`,
 *   '--speed': Math.abs(x.velocity),
 * }));
 */
export function draw<S extends Sources<S>>(element: Drawable, sources: S, fn: (samples: Samples<S>) => Style): Dispose {
  // What was last written, by property name: the value fn returned and its string. Kept across
  // frames, so a frame builds no object of its own; an entry is made only for a new property.
  const written = new Map<string, Written>();
  const write = (name: string, value: string) => element.style.setProperty(cssName(name), value);
  return onFrame(sources, (samples) => {
    const style = fn(samples);
    // A property no longer returned (or returned as undefined) is written as '', which removes it.
    for (const name of written.keys()) {
      if (style[name] === undefined) {
        written.delete(name);
        write(name, '');
      }
    }
    for (const name in style) {
      const value = style[name];
      if (value === undefined) continue;
      let last = written.get(name);
      // A value equal to the last one needs no string; one of another type (1 and '1') may
      // still give the same string.
      if (last?.value === value) continue;
      const text = String(value);
      if (last === undefined) written.set(name, (last = { value, text: undefined }));
      last.value = value;
      if (text !== last.text) {
        last.text = text;
        write(name, text);
      }
    }
  });
}
