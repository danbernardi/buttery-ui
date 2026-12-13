/** The layout of the interrupt playground, shared by the component and its stories. */

export interface Point {
  x: number;
  y: number;
}

export const WIDTH = 640;
export const HEIGHT = 360;
/** Where the dot starts, and where Reset Jumps it back to. */
export const CENTER: Point = { x: WIDTH / 2, y: HEIGHT / 2 };
/** The two Targets of the "Retarget at …ms" button: first top right, then bottom right. */
export const FIRST_TARGET: Point = { x: WIDTH - 60, y: 60 };
export const SECOND_TARGET: Point = { x: WIDTH - 60, y: HEIGHT - 60 };

/** The CSS transform that draws something at `point`. */
export const translate = ({ x, y }: Point) => `translate(${x}px, ${y}px)`;
