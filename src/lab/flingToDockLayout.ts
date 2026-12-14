/** The layout of the fling-to-dock demo, shared by the component and its stories. */
import { describeSetting, type DurationSetting, type SpringSetting } from '@buttery-ui/motion';
import type { Point } from './point';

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

/** The longest a capture takes, in seconds: for a puck that has all but stopped by the time it is captured. */
export const CAPTURE_SLOWEST = 1.2;

/**
 * The setting of the spring that pulls a captured puck into its dock, matched to how fast the
 * puck arrived, so the pull carries on the throw rather than taking over from it. A spring's pull
 * grows with distance, not with how fast the puck arrives: one stiff enough for a hard throw
 * yanks a slow drift forward many times faster than it was moving. So the duration is the one
 * whose top speed over `distance` px is about `speed` px/s: a slow drift is drawn in gently, and
 * a hard throw snaps in. It is never faster than `fastest`, whose bounce it keeps, and never
 * slower than {@link CAPTURE_SLOWEST}.
 *
 * Without bounce, a spring that sets out from rest `distance` px away peaks at `distance × ω / e`,
 * where ω = 2π / duration; setting that equal to `speed` gives the duration below. Arriving with
 * that speed already, it peaks about 13% above it.
 */
export function captureSetting({
  distance,
  speed,
  fastest,
}: {
  /** How far the puck is from the dock when it is captured, in px. */
  distance: number;
  /** How fast it is moving then, in px per second. */
  speed: number;
  /** The setting for the hardest throws: the fastest the pull may be. */
  fastest: SpringSetting;
}): Required<DurationSetting> {
  const { duration: shortest, bounce } = describeSetting(fastest);
  const matched = speed > 0 ? (2 * Math.PI * distance) / (Math.E * speed) : CAPTURE_SLOWEST;
  return { duration: Math.min(CAPTURE_SLOWEST, Math.max(shortest, matched)), bounce };
}
