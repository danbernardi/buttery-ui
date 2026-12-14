import { derive, type Derived } from './derive.js';
import { isReducedMotion } from './reduced.js';
import type { Source } from './source.js';
import type { Motion } from './spring.js';

// Effects: ready-made Derived values driven by velocity. Each is a few lines on top of
// `derive`, meant to be read as an example of writing your own. Every Effect is neutral when
// its source's velocity is 0, so it settles back as its source comes to Rest, and is held
// neutral in Reduced motion, where it sees a velocity of 0.

/**
 * Derives an Effect from one source's value and velocity (internal). The one place every
 * Effect samples its source, so they all stay neutral at velocity 0 together, and all turn
 * neutral in Reduced motion by seeing velocity 0.
 */
const effect = (source: Source, fn: (motion: Motion) => number): Derived =>
  derive({ source }, ({ source }) => fn(isReducedMotion() ? { value: source.value, velocity: 0 } : source));

/** Options for {@link stretch}. */
export interface StretchOptions {
  /** The most it stretches, as a fraction of its size: 0.2 is up to 20% longer. Defaults to 0.2. */
  max?: number;
  /**
   * The speed, in the source's units per second, at which it reaches about three quarters of
   * `max`. Lower stretches more easily. Defaults to 3000.
   */
  speed?: number;
}

/** A {@link stretch} Effect: two scales whose product is always 1. */
export interface Stretch {
  /** The scale along the direction of motion: 1 at Rest, up to `1 + max` when moving fast. */
  along: Derived;
  /** The scale across the direction of motion: always `1 / along`, so volume is preserved. */
  across: Derived;
  /** Stops following the source and releases every subscription. */
  dispose(): void;
}

/**
 * A volume-preserving stretch: the faster `source` moves, the longer an element grows along its
 * motion and the thinner across it, with `along × across = 1` so it never looks bigger or
 * smaller. Neutral (`1`, `1`) at Rest, and throughout Reduced motion.
 *
 * @param source - What drives it, usually the Spring of the axis the element moves along.
 * @param options - How much it stretches, and how fast it must move to.
 * @returns The two scales, drawable like any Spring.
 *
 * @example
 * const { along, across } = stretch(x);
 * draw(ball, { x, along, across }, ({ x, along, across }) => ({
 *   transform: `translateX(${x.value}px) scale(${along.value}, ${across.value})`,
 * }));
 */
export function stretch(source: Source, { max = 0.2, speed = 3000 }: StretchOptions = {}): Stretch {
  const along = effect(source, ({ velocity }) => 1 + max * Math.tanh(Math.abs(velocity) / speed));
  const across = derive({ along }, ({ along }) => 1 / along.value);
  return {
    along,
    across,
    dispose() {
      across.dispose();
      along.dispose();
    },
  };
}

/** Options for {@link tilt}. */
export interface TiltOptions {
  /** The most it leans, in degrees, either way. Defaults to 15. */
  max?: number;
  /**
   * The speed, in the source's units per second, at which it leans about three quarters of
   * `max`. Lower leans more easily. Defaults to 1500.
   */
  speed?: number;
}

/**
 * A tilt: an angle, in degrees, that leans with the velocity of `source`, positive while it moves
 * up its axis and negative while it moves down, easing toward `max` the faster it goes. Neutral
 * (`0`) at Rest, so whatever it tilts settles flat, and throughout Reduced motion.
 *
 * @param source - What drives it, such as the Spring of a dragged card's x position.
 * @param options - How far it leans, and how fast it must move to.
 * @returns The angle in degrees, drawable like any Spring.
 *
 * @example
 * const lean = tilt(x);
 * draw(card, { x, lean }, ({ x, lean }) => ({
 *   transform: `translateX(${x.value}px) perspective(800px) rotateY(${lean.value}deg)`,
 * }));
 */
export function tilt(source: Source, { max = 15, speed = 1500 }: TiltOptions = {}): Derived {
  return effect(source, ({ velocity }) => max * Math.tanh(velocity / speed));
}
