/** The layout of the fling-to-dock demo, shared by the component and its stories. */

/** Size of the stage the puck is thrown across, in px. */
export const WIDTH = 640;
export const HEIGHT = 400;
/** Size of the puck (and of a dock), in px. */
export const PUCK = 64;
/** The gap between the puck at its bounds and the edges of the stage, in px. */
export const MARGIN = 16;

/** The range the puck's top-left corner may come to Rest in, per axis. */
export const BOUNDS = {
  x: { min: MARGIN, max: WIDTH - PUCK - MARGIN },
  y: { min: MARGIN, max: HEIGHT - PUCK - MARGIN },
} as const;

/** A position of the puck's top-left corner on the stage, in px. */
export interface Point {
  x: number;
  y: number;
}

/** A place the puck can be captured by, and comes to Rest in. */
export interface Dock extends Point {
  name: string;
}

/** The docks, by where the puck rests in each. */
export const DOCKS: readonly Dock[] = [
  { name: 'Top', x: 288, y: 48 },
  { name: 'Right', x: 512, y: 168 },
  { name: 'Bottom', x: 288, y: 288 },
];

/** How close, in px, a thrown puck must pass to a dock to be captured by it. */
export const CAPTURE_RADIUS = 56;

/** Where the puck starts, at Rest at the left of the stage, outside every dock. */
export const START: Point = { x: 48, y: 168 };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The capture rule of one throw: returns a function to call with the puck's position every frame
 * of the throw, which returns the index of the dock that captures it, once, then never again,
 * so the puck can't flip between docks. A dock captures the puck when it comes within `radius`
 * of it (the nearest one, if several are that close). The docks the throw starts in, at `from`,
 * don't capture it until it has left them, so the puck can be thrown out of a dock.
 */
export function captureOnce(docks: readonly Point[], radius: number, from: Point) {
  let captured = false;
  // The docks the throw is still inside of since it started.
  const leaving = new Set(docks.filter((dock) => distance(dock, from) <= radius));
  return (point: Point): number | undefined => {
    if (captured) return undefined;
    for (const dock of leaving) if (distance(dock, point) > radius) leaving.delete(dock);
    let nearest: number | undefined;
    docks.forEach((dock, i) => {
      if (leaving.has(dock) || distance(dock, point) > radius) return;
      if (nearest === undefined || distance(dock, point) < distance(docks[nearest], point)) nearest = i;
    });
    if (nearest !== undefined) captured = true;
    return nearest;
  };
}

/** The puck's transform at `point`. */
export const puckTransform = ({ x, y }: Point) => `translate(${x}px, ${y}px)`;

const POSITION = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/;

/** Reads a position back from a transform written by {@link puckTransform}. */
export function readPosition(transform: string): Point {
  const match = POSITION.exec(transform);
  if (!match) throw new Error(`Unexpected transform: ${transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}
