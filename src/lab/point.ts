/** Positions on a demo's stage, and the transforms that draw them, shared by the lab demos. */

/** A position on a demo's stage, in px. */
export interface Point {
  x: number;
  y: number;
}

/** The CSS transform that draws something at `point`. */
export const translate = ({ x, y }: Point) => `translate(${x}px, ${y}px)`;

const POSITION = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/;

/** Reads a position back from a transform written by {@link translate}. */
export function readPosition(transform: string): Point {
  const match = POSITION.exec(transform);
  if (!match) throw new Error(`Unexpected transform: ${transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}
