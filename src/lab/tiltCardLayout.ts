/** The layout of the tilt card demo, shared by the component and its stories. */

/** Size of the stage the card moves on, in px. */
export const WIDTH = 560;
export const HEIGHT = 340;
/** How far "Toss" sends the card to either side of the center, in px. */
export const TOSS = 160;

/** Where the card is (from the center of the stage, in px) and how far it leans (in degrees). */
export interface CardPose {
  x: number;
  y: number;
  /** Lean around the vertical axis, from horizontal velocity. */
  leanX: number;
  /** Lean around the horizontal axis, from vertical velocity. */
  leanY: number;
}

/**
 * The card's transform: moved to its position, then leaning into its motion in perspective, its
 * leading edge tipping away as if pushed through the air.
 */
export const cardTransform = ({ x, y, leanX, leanY }: CardPose) =>
  `translate(${x}px, ${y}px) perspective(800px) rotateY(${leanX}deg) rotateX(${-leanY}deg)`;

const POSE =
  /translate\(([-\d.e]+)px, ([-\d.e]+)px\) perspective\(800px\) rotateY\(([-\d.e]+)deg\) rotateX\(([-\d.e]+)deg\)/;

/** Reads a pose back from a transform written by {@link cardTransform}. */
export function readPose(transform: string): CardPose {
  const match = POSE.exec(transform);
  if (!match) throw new Error(`Unexpected transform: ${transform}`);
  return { x: Number(match[1]), y: Number(match[2]), leanX: Number(match[3]), leanY: 0 - Number(match[4]) };
}
