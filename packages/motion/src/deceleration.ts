import { isReducedMotion } from './reduced.js';

/**
 * The name of a deceleration Preset: how slippery the surface a Coast glides on is.
 *
 * - `slippery`: the default; glides far, like a native scroll view.
 * - `firm`: glides about a fifth as far.
 * - `sticky`: glides about a tenth as far. Reduced motion uses it.
 */
export type DecelerationName = 'slippery' | 'firm' | 'sticky';

/**
 * How quickly a Coast slows: a {@link DecelerationName | Preset} name, or the fraction of its
 * velocity kept every millisecond, as in native scroll views (between 0 and 1, both excluded;
 * the closer to 1, the further it glides). Shared by {@link projection} and Coasts, so a Coast
 * always comes to Rest at its Projection.
 *
 * @example
 * projection(x, velocity, 'firm');
 * projection(x, velocity, 0.995);
 */
export type Deceleration = DecelerationName | number;

/**
 * The deceleration Presets, as the fraction of velocity kept every millisecond.
 *
 * @example
 * projection(0, 1000, decelerations.firm); // same as projection(0, 1000, 'firm')
 */
export const decelerations: Readonly<Record<DecelerationName, number>> = {
  slippery: 0.998,
  firm: 0.99,
  sticky: 0.98,
};

/**
 * How quickly a Coast slows on a surface, per second: its velocity is `v · e^(-rate · t)`
 * with `t` in seconds, so it travels `v / rate` in all. In Reduced motion it is never slower
 * than `sticky`'s, so a released element doesn't travel far on its own.
 *
 * Internal: shared by {@link projection} and Coasts.
 */
export function decelerationRate(deceleration: Deceleration = 'slippery', reduced: boolean): number {
  let kept = typeof deceleration === 'string' ? decelerations[deceleration] : deceleration;
  if (reduced) kept = Math.min(kept, decelerations.sticky);
  return -1000 * Math.log(kept);
}

/**
 * The Projection: where a Coast from `position` with `velocity` comes to Rest. Use it on
 * Release to decide where a thrown element should end up, such as which Snap point to go to.
 *
 * In Reduced motion it uses the `sticky` Preset (or the given deceleration, if stickier), so
 * a flick travels a shorter distance.
 *
 * @param position - Where the Coast starts.
 * @param velocity - Its velocity, in units per second, as a Release reports it.
 * @param deceleration - How slippery the surface is (see {@link Deceleration}). Defaults to
 *   `'slippery'`.
 *
 * @example
 * projection(0, 1000); // ≈ 499.5: a 1000 px/s flick glides about half a screen
 * projection(0, 1000, 'sticky'); // ≈ 49.5
 */
export function projection(position: number, velocity: number, deceleration?: Deceleration): number {
  return position + velocity / decelerationRate(deceleration, isReducedMotion());
}
