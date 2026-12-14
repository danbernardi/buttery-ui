import { sides, type Bounds } from '../bounds.js';

/**
 * How hard a Rubber band pulls back: the fraction of movement followed just past a bound.
 * Internal; draggable inverts the Rubber band with it.
 */
export const RESISTANCE = 0.55;

/**
 * How far past a bound an element is drawn when dragged `overflow` past it, below `range`:
 * (1 - 1 / (x + 1)) · range with x = overflow · 0.55 / range, written as x / (x + 1) so it
 * stays exact just past the bound.
 */
const drawnPast = (overflow: number, range: number) => {
  const x = (overflow * RESISTANCE) / range;
  return (x / (x + 1)) * range;
};

/**
 * Rubber band: maps a dragged value to where the element should be drawn, as native scroll
 * views do. Within `bounds` it is unchanged; past a bound the element follows less and less the
 * further the drag goes, never more than `range` past it. It is continuous at the bounds,
 * where it follows at 0.55 of the drag's speed, and always moves the same way as the drag.
 *
 * @param value - The dragged value, such as the pointer's position plus where the drag began.
 * @param bounds - The allowed range. A side left out is not resisted.
 * @param range - How far past a bound the element can ever go, such as the element's size.
 *   Must be greater than 0.
 *
 * @example
 * // While dragging: follow the pointer, with resistance past either end.
 * x.jump(rubberBand(start + pointerOffset, { min: 0, max: 600 }, trackWidth));
 */
export function rubberBand(value: number, bounds: Bounds, range: number): number {
  const { min, max } = sides(bounds);
  if (value > max) return max + drawnPast(value - max, range);
  if (value < min) return min - drawnPast(min - value, range);
  return value;
}
