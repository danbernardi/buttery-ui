/** The layout of the interrupt playground, shared by the component and its stories. */

export interface Point {
  x: number;
  y: number;
}

export const WIDTH = 640;
export const HEIGHT = 360;
/** Where the dot starts, and where Reset Jumps it back to. */
export const CENTER: Point = { x: WIDTH / 2, y: HEIGHT / 2 };
/** How far the Targets of the "Retarget at …ms" button stay from the edges. */
export const MARGIN = 60;
/** How far, at most, each of those Targets is nudged inward from its corner. */
export const JITTER = 50;
/**
 * How far, at most, the second Target drifts back toward where the dot came from, on the axis
 * it would otherwise share with the first Target, as a share of the frame's size on that axis.
 */
export const DRIFT = 0.4;

/** A random number in [0, 1), like `Math.random`. */
export type Random = () => number;

/**
 * The two Targets of the "Retarget at …ms" button, chosen from where the dot is now, so the
 * Retarget always forces a sharp turn while the dot is moving fast:
 *
 * 1. The corner diagonally opposite the dot, so it crosses the frame.
 * 2. That corner with one axis flipped (which one is random), drifted back by up to `DRIFT`
 *    on the other axis, so it isn't straight in line with the first. The drift only ever goes
 *    back toward where the dot came from, so the path still turns by more than 90°.
 *
 * Each Target is also nudged inward from its corner by up to `JITTER`, so repeated presses
 * differ. With `random` returning 0, from the center this is top right, then bottom right.
 */
export function retargetPair(from: Point, random: Random): [Point, Point] {
  const left = (r: number) => MARGIN + r * JITTER;
  const right = (r: number) => WIDTH - MARGIN - r * JITTER;
  const top = (r: number) => MARGIN + r * JITTER;
  const bottom = (r: number) => HEIGHT - MARGIN - r * JITTER;

  const goRight = from.x <= CENTER.x;
  const goUp = from.y >= CENTER.y;
  const first = { x: goRight ? right(random()) : left(random()), y: goUp ? top(random()) : bottom(random()) };

  // Back toward where the dot came from: left if it went right, down if it went up.
  const driftX = (goRight ? -1 : 1) * random() * DRIFT * WIDTH;
  const driftY = (goUp ? 1 : -1) * random() * DRIFT * HEIGHT;
  const flipX = random() >= 0.5;
  const second = flipX
    ? { x: goRight ? left(random()) : right(random()), y: first.y + driftY }
    : { x: first.x + driftX, y: goUp ? bottom(random()) : top(random()) };
  return [first, second];
}

/** The CSS transform that draws something at `point`. */
export const translate = ({ x, y }: Point) => `translate(${x}px, ${y}px)`;
