/** The range a value may move in. A side left out is unbounded. */
export interface Bounds {
  /** The lowest value. */
  min?: number;
  /** The highest value. */
  max?: number;
}

/** `bounds` with both sides given: a side left out is unbounded (infinite). Internal. */
export const sides = ({ min = -Infinity, max = Infinity }: Bounds = {}): Required<Bounds> => ({ min, max });

/** `value`, held within `bounds`. Internal. */
export const clamp = (value: number, bounds: Bounds): number => {
  const { min, max } = sides(bounds);
  return Math.min(max, Math.max(min, value));
};
