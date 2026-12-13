import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { InterruptPlayground } from './InterruptPlayground';
import { CENTER, FIRST_TARGET, SECOND_TARGET, translate, type Point } from './interruptPlaygroundLayout';

const meta = {
  component: InterruptPlayground,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof InterruptPlayground>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Reads where the dot is drawn, from its transform. */
function drawnAt(dot: HTMLElement): Point {
  const match = /translate\(([-\d.e]+)px, ([-\d.e]+)px\)/.exec(dot.style.transform);
  if (!match) throw new Error(`Unexpected transform: ${dot.style.transform}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}

/** Records every position the dot is drawn at, frame by frame, until `done` holds for one. */
async function watchDot(dot: HTMLElement, done: (point: Point) => boolean, timeout = 4000): Promise<Point[]> {
  const path = [drawnAt(dot)];
  const started = performance.now();
  while (!done(path[path.length - 1])) {
    if (performance.now() - started > timeout) throw new Error(`Gave up watching the dot at ${dot.style.transform}`);
    await new Promise(requestAnimationFrame);
    path.push(drawnAt(dot));
  }
  return path;
}

/** Watches the dot until it is drawn exactly at `point`, which only happens at Rest there. */
const untilAt = (point: Point) => (p: Point) => translate(p) === translate(point);

/**
 * Click to send the dot somewhere, click again mid-flight. Runs on `@buttery-ui/motion`'s
 * public API only. The play function sets a Target, Retargets it 150ms in, and checks the
 * dot comes to Rest at the second Target.
 */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    await userEvent.click(canvas.getByRole('button', { name: /retarget at 150ms/i }));
    await watchDot(dot, untilAt(SECOND_TARGET));
    await expect(dot.style.transform).toBe(translate(SECOND_TARGET));
  },
};

/** Overdamped: no overshoot, but a Retarget still bends the path instead of turning a corner. */
export const NoOvershoot: Story = {
  args: { setting: { stiffness: 700, damping: 55 } },
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    await userEvent.click(canvas.getByRole('button', { name: /retarget at/i }));
    const path = await watchDot(dot, untilAt(SECOND_TARGET));
    // It never goes past the second Target on either axis.
    await expect(Math.max(...path.map((p) => p.x))).toBeLessThanOrEqual(SECOND_TARGET.x);
    await expect(Math.max(...path.map((p) => p.y))).toBeLessThanOrEqual(SECOND_TARGET.y);
  },
};

/** A heavy dot: momentum carries it a long way past the point where you Retarget it. */
export const Heavy: Story = {
  args: { setting: { stiffness: 200, damping: 10, mass: 3 } },
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    await userEvent.click(canvas.getByRole('button', { name: /retarget at/i }));
    // It swings down past the second Target.
    const path = await watchDot(dot, (p) => p.y > SECOND_TARGET.y);
    await expect(path[path.length - 1].y).toBeGreaterThan(SECOND_TARGET.y);
  },
};

/** A Retarget late in the motion, when the dot has already reached its first Target. */
export const LateRetarget: Story = {
  args: { retargetAfter: 400 },
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    await userEvent.click(canvas.getByRole('button', { name: /retarget at 400ms/i }));
    const path = await watchDot(dot, untilAt(SECOND_TARGET));
    // Before the Retarget, it got all the way up to (and past) its first Target.
    await expect(Math.min(...path.map((p) => p.y))).toBeLessThan(FIRST_TARGET.y);
  },
};

/** Reset Jumps the dot back to the center with no motion, and cancels a pending Retarget. */
export const ResetJumps: Story = {
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    await userEvent.click(canvas.getByRole('button', { name: /retarget at/i }));
    await userEvent.click(canvas.getByRole('button', { name: 'Reset' }));
    await expect(dot.style.transform).toBe(translate(CENTER));
    // Still there after the second Target would have been set.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(dot.style.transform).toBe(translate(CENTER));
  },
};
