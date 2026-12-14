import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { InterruptPlayground } from './InterruptPlayground';
import { CENTER, WIDTH, retargetPair, translate, type Point } from './interruptPlaygroundLayout';

/** No randomness: the button's Targets from the center are exactly top right, then bottom right. */
const pinned = () => 0;
const [FIRST_TARGET, SECOND_TARGET] = retargetPair(CENTER, pinned);

const meta = {
  component: InterruptPlayground,
  parameters: { layout: 'centered' },
  args: { random: pinned },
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

/** Watches the dot from when it starts moving until it has been drawn in one place for several frames. */
async function watchRun(dot: HTMLElement): Promise<Point[]> {
  const start = drawnAt(dot);
  const path = await watchDot(dot, (p) => translate(p) !== translate(start));
  let still = 0;
  await watchDot(dot, (p) => {
    const last = path[path.length - 1];
    still = translate(p) === translate(last) ? still + 1 : 0;
    path.push(p);
    return still >= 5;
  });
  return path;
}

/** How far the path reaches across the frame, left to right. */
const span = (path: Point[]) => Math.max(...path.map((p) => p.x)) - Math.min(...path.map((p) => p.x));

/**
 * Click to send the dot somewhere, click again mid-flight. Runs on `@buttery-ui/motion`'s
 * public API only. "Retarget at 150ms" picks its Targets from where the dot is, with a little
 * randomness, so every press sends it across the frame and then turns it sharply. The play
 * function presses it twice and checks both runs cross the frame, rather than bouncing in place.
 */
export const Default: Story = {
  args: { random: Math.random },
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    const button = canvas.getByRole('button', { name: /retarget at 150ms/i });
    await userEvent.click(button);
    await expect(span(await watchRun(dot))).toBeGreaterThan(WIDTH / 4);
    await userEvent.click(button);
    await expect(span(await watchRun(dot))).toBeGreaterThan(WIDTH / 2);
  },
};

/** With the randomness pinned, the Retarget sends the dot top right, then bottom right, where it comes to Rest. */
export const PinnedTargets: Story = {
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

/**
 * Reset Jumps the dot back to the center with no motion, and cancels a pending Retarget.
 * Like every move, the Jump is drawn on the next frame, straight at the center.
 */
export const ResetJumps: Story = {
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    await userEvent.click(canvas.getByRole('button', { name: /retarget at/i }));
    await userEvent.click(canvas.getByRole('button', { name: 'Reset' }));
    const path = await watchDot(dot, untilAt(CENTER));
    // No frame drawn in between: the frame after Reset shows the dot at the center.
    await expect(path.length).toBeLessThanOrEqual(2);
    // Still there after the second Target would have been set.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(dot.style.transform).toBe(translate(CENTER));
  },
};

/**
 * Slow motion runs engine time at a quarter speed: long after the dot would have settled
 * at full speed, it is still on its way. Turned off mid-flight, it carries on with no jump.
 */
export const SlowMotion: Story = {
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    const slowMotion = canvas.getByRole('button', { name: /slow motion/i });
    await userEvent.click(slowMotion);
    await expect(slowMotion).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: /retarget at/i }));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    // Still moving: drawn somewhere new within a few frames.
    const before = drawnAt(dot);
    const path = await watchDot(dot, (p) => translate(p) !== translate(before));
    await expect(path.length).toBeLessThan(10);
    // Back at full speed, it comes to Rest at the second Target.
    await userEvent.click(slowMotion);
    await expect(slowMotion).toHaveAttribute('aria-pressed', 'false');
    await watchDot(dot, untilAt(SECOND_TARGET));
  },
};

/** Pause freezes the dot; Step moves it one frame at a time, and Resume lets it carry on. */
export const PauseAndStep: Story = {
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByRole('img', { name: 'Dot' });
    await userEvent.click(canvas.getByRole('button', { name: 'Pause' }));
    await userEvent.click(canvas.getByRole('button', { name: /retarget at/i }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    // Paused: the Targets are set, but the dot has not moved.
    await expect(dot.style.transform).toBe(translate(CENTER));

    const step = canvas.getByRole('button', { name: 'Step' });
    await userEvent.click(step);
    const first = drawnAt(dot);
    await expect(translate(first)).not.toBe(translate(CENTER));
    await userEvent.click(step);
    const second = drawnAt(dot);
    await expect(translate(second)).not.toBe(translate(first));
    // Two frames are a small step, nowhere near the Target yet.
    await expect(Math.abs(second.x - CENTER.x)).toBeLessThan(Math.abs(SECOND_TARGET.x - CENTER.x) / 2);

    // Still frozen between steps.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(dot.style.transform).toBe(translate(second));
    await userEvent.click(canvas.getByRole('button', { name: 'Resume' }));
    await watchDot(dot, untilAt(SECOND_TARGET));
  },
};
