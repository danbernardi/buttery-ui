/** The layout of the picture-in-picture demo, shared by the component and its stories. */

/** Size of the screen the window floats over, in px. */
export const WIDTH = 640;
export const HEIGHT = 400;
/** Size of the floating window, in px. */
export const WINDOW_WIDTH = 176;
export const WINDOW_HEIGHT = 104;
/** The gap between a docked window and the edges of the screen, in px. */
export const MARGIN = 16;

/**
 * The window's Snap points along each axis: its left (or top) edge docked to either side. One
 * per axis is chosen on Release, so together they make the four corners.
 */
export const SNAP_POINTS = {
  x: [MARGIN, WIDTH - WINDOW_WIDTH - MARGIN],
  y: [MARGIN, HEIGHT - WINDOW_HEIGHT - MARGIN],
} as const;

/** A position of the window's top-left corner on the screen, in px. */
export interface Point {
  x: number;
  y: number;
}

/** The four corners the window docks in, clockwise from the top left. */
export const CORNERS: readonly Point[] = [
  { x: SNAP_POINTS.x[0], y: SNAP_POINTS.y[0] },
  { x: SNAP_POINTS.x[1], y: SNAP_POINTS.y[0] },
  { x: SNAP_POINTS.x[1], y: SNAP_POINTS.y[1] },
  { x: SNAP_POINTS.x[0], y: SNAP_POINTS.y[1] },
];

/** The window's transform at `point`. */
export const windowTransform = ({ x, y }: Point) => `translate(${x}px, ${y}px)`;

const POSITION = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/;

/** Reads a position back from a transform written by {@link windowTransform}. */
export function readPosition(transform: string): Point {
  const match = POSITION.exec(transform);
  if (!match) throw new Error(`Unexpected transform: ${transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}

/** The corner after the one nearest `point`, clockwise. */
export function nextCorner(point: Point): Point {
  const distance = (corner: Point) => Math.hypot(corner.x - point.x, corner.y - point.y);
  const nearest = CORNERS.reduce((best, corner) => (distance(corner) < distance(best) ? corner : best));
  return CORNERS[(CORNERS.indexOf(nearest) + 1) % CORNERS.length];
}
