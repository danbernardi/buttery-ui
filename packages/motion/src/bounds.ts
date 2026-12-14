/** The range a value may move in. A side left out is unbounded. */
export interface Bounds {
  /** The lowest value. */
  min?: number;
  /** The highest value. */
  max?: number;
}
