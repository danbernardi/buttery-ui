import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { TiltCard } from './TiltCard';
import { TOSS, readPose, type CardPose } from './tiltCardLayout';

const meta = {
  component: TiltCard,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof TiltCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Records the card's pose every frame from before `act` runs, until the card has moved and then
 * been drawn the same for several frames in a row, which only happens at Rest. Recording starts
 * first, so no frame of the motion `act` starts is missed. Returns every pose drawn.
 */
async function recordMotion(card: HTMLElement, act: () => Promise<void>, timeout = 4000): Promise<CardPose[]> {
  const recording = (async () => {
    const poses: CardPose[] = [];
    const started = performance.now();
    let moved = false;
    let still = 0;
    let last = card.style.transform;
    while (!moved || still < 5) {
      if (performance.now() - started > timeout) throw new Error(`Gave up waiting for Rest at ${card.style.transform}`);
      await new Promise(requestAnimationFrame);
      const now = card.style.transform;
      if (now === last) still++;
      else [moved, still] = [true, 0];
      last = now;
      poses.push(readPose(now));
    }
    return poses;
  })();
  await act();
  return recording;
}

/** Checks a pose to within rounding: pointer positions on the page can be fractional. */
async function expectPose(pose: CardPose, expected: CardPose) {
  for (const key of ['x', 'y', 'leanX', 'leanY'] as const) await expect(pose[key]).toBeCloseTo(expected[key], 6);
}

/** The card at Rest in the center of the stage, flat. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const pose = readPose(canvas.getByRole('img', { name: 'Card' }).style.transform);
    await expect(pose).toEqual({ x: 0, y: 0, leanX: 0, leanY: 0 });
  },
};

/**
 * Toss sends the card to the right: it leans into the motion on the way (the tilt Effect of
 * its x Spring), then settles flat at its Target. Toss again and it leans the other way.
 */
export const Toss: Story = {
  play: async ({ canvas, userEvent }) => {
    const card = canvas.getByRole('img', { name: 'Card' });
    const toss = canvas.getByRole('button', { name: 'Toss' });

    let poses = await recordMotion(card, () => userEvent.click(toss));
    await expect(Math.max(...poses.map((p) => p.leanX))).toBeGreaterThan(5);
    await expect(poses[poses.length - 1]).toEqual({ x: TOSS, y: 0, leanX: 0, leanY: 0 });

    poses = await recordMotion(card, () => userEvent.click(toss));
    await expect(Math.min(...poses.map((p) => p.leanX))).toBeLessThan(-5);
    await expect(poses[poses.length - 1]).toEqual({ x: -TOSS, y: 0, leanX: 0, leanY: 0 });
  },
};

/**
 * Press in the middle of the stage and move down and to the right: the card follows the pointer,
 * leaning with its velocity on both axes, and settles flat under it. On Release it flies back to
 * the center, leaning the other way, and settles flat again.
 */
export const Drag: Story = {
  play: async ({ canvas, userEvent }) => {
    const card = canvas.getByRole('img', { name: 'Card' });
    const stage = canvas.getByRole('application');
    const { left, top, width, height } = stage.getBoundingClientRect();
    const at = (dx: number, dy: number) => ({ clientX: left + width / 2 + dx, clientY: top + height / 2 + dy });

    const held = await recordMotion(card, () =>
      userEvent.pointer([
        { keys: '[MouseLeft>]', target: stage, coords: at(0, 0) },
        { target: stage, coords: at(200, 120) },
      ]),
    );
    await expect(Math.max(...held.map((p) => p.leanX))).toBeGreaterThan(3);
    await expect(Math.max(...held.map((p) => p.leanY))).toBeGreaterThan(3);
    await expectPose(held[held.length - 1], { x: 200, y: 120, leanX: 0, leanY: 0 });

    const released = await recordMotion(card, () =>
      userEvent.pointer({ keys: '[/MouseLeft]', target: stage, coords: at(200, 120) }),
    );
    await expect(Math.min(...released.map((p) => p.leanX))).toBeLessThan(-3);
    await expect(Math.min(...released.map((p) => p.leanY))).toBeLessThan(-3);
    await expect(released[released.length - 1]).toEqual({ x: 0, y: 0, leanX: 0, leanY: 0 });
  },
};

/**
 * Fling: press, sweep right fast, and let go while still moving. On Release the card is handed
 * the pointer's velocity (a Velocity handoff), so it carries on past where it was let go before
 * flying back to the center and settling flat.
 */
export const Fling: Story = {
  play: async ({ canvas, userEvent }) => {
    const card = canvas.getByRole('img', { name: 'Card' });
    const stage = canvas.getByRole('application');
    const { left, top, width, height } = stage.getBoundingClientRect();
    const at = (dx: number) => ({ clientX: left + width / 2 + dx, clientY: top + height / 2 });
    const frame = () => new Promise(requestAnimationFrame);

    let releasedAt = 0;
    const poses = await recordMotion(card, async () => {
      await userEvent.pointer({ keys: '[MouseLeft>]', target: stage, coords: at(-100) });
      // A quick sweep to the right: about 50px a frame, some 3000px/s.
      for (const dx of [-50, 0]) {
        await frame();
        await userEvent.pointer({ target: stage, coords: at(dx) });
      }
      releasedAt = readPose(card.style.transform).x;
      await userEvent.pointer({ keys: '[/MouseLeft]', target: stage, coords: at(0) });
    });
    const after = poses.slice(poses.findIndex((p) => p.x === releasedAt) + 1);
    // It carried on to the right after it was let go…
    await expect(Math.max(...after.map((p) => p.x))).toBeGreaterThan(releasedAt + 20);
    // …then came back to the center, flat.
    await expect(poses[poses.length - 1]).toEqual({ x: 0, y: 0, leanX: 0, leanY: 0 });
  },
};
