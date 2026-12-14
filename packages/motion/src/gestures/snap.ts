import { projection, type Deceleration } from '../deceleration.js';

/** Options for {@link selectSnapPoint}. */
export interface SnapOptions {
  /**
   * How slippery the surface is when projecting the Release (see {@link Deceleration}).
   * Defaults to `'slippery'`. In Reduced motion, `'sticky'` is used instead.
   */
  deceleration?: Deceleration;
  /**
   * The speed, in units per second, above which a Release counts as a flick: a flick whose
   * Projection lands back on the Snap point it started nearest to advances one step anyway.
   * Defaults to 500.
   */
  flickVelocity?: number;
}

/** The index of the point nearest to `position`; the first one on a tie. */
function nearest(points: readonly number[], position: number): number {
  let best = 0;
  for (let i = 1; i < points.length; i++) {
    if (Math.abs(points[i] - position) < Math.abs(points[best] - position)) best = i;
  }
  return best;
}

/**
 * Chooses the Snap point a released element should go to: the one nearest to its
 * {@link projection | Projection}. A flick (faster than `flickVelocity`) that would land back
 * on the Snap point it started nearest to advances one step in its direction instead, unless
 * there is none further that way.
 *
 * @param points - The Snap points, as positions, in any order. Must not be empty.
 * @param position - Where the element is on Release.
 * @param velocity - Its velocity on Release, in units per second.
 * @param options - How slippery the surface is and how fast a flick is (see {@link SnapOptions}).
 * @returns The index of the chosen Snap point in `points`.
 *
 * @example
 * const stops = [0, 300, 600];
 * const i = selectSnapPoint(stops, x.value, velocity);
 * x.setTarget(stops[i], { velocity }); // Velocity handoff
 */
export function selectSnapPoint(
  points: readonly number[],
  position: number,
  velocity: number,
  { deceleration, flickVelocity = 500 }: SnapOptions = {},
): number {
  const from = nearest(points, position);
  const to = nearest(points, projection(position, velocity, deceleration));
  if (to !== from || Math.abs(velocity) <= flickVelocity) return to;
  // The nearest Snap point beyond the current one, in the direction of the flick.
  const direction = Math.sign(velocity);
  let next = from;
  let closest = Infinity;
  for (let i = 0; i < points.length; i++) {
    const ahead = (points[i] - points[from]) * direction;
    if (ahead > 0 && ahead < closest) [next, closest] = [i, ahead];
  }
  return next;
}
