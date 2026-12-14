import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { FlingToDock } from './FlingToDock';
import { BOUNDS, CAPTURE_RADIUS, DOCKS, PUCK, START } from './flingToDockLayout';
import type { Point } from './point';
import { editablePhysics, frame, from, motionArgTypes, path, positionOf, restOf, type Sample } from './storyHelpers';

const meta = {
  component: FlingToDock,
  parameters: { layout: 'centered' },
  // The component's defaults, filled in so every control starts editable.
  args: {
    setting: editablePhysics('snappy'),
    deceleration: 'slippery',
    radius: CAPTURE_RADIUS,
    rubberBand: PUCK,
  },
  argTypes: motionArgTypes,
} satisfies Meta<typeof FlingToDock>;

export default meta;
type Story = StoryObj<typeof meta>;

const [top, right] = DOCKS;

/** The puck's speed, in px per second, between each pair of frames of `samples`. */
const speeds = (samples: Sample[]) =>
  samples.slice(1).map((s, i) => {
    const prev = samples[i];
    return (1000 * Math.hypot(s.x - prev.x, s.y - prev.y)) / (s.time - prev.time);
  });

/** Presses the puck and drags it by `step` px a frame, four times, then lets go while it moves. */
async function fling(
  puck: HTMLElement,
  userEvent: Parameters<NonNullable<Story['play']>>[0]['userEvent'],
  step: Point,
) {
  const start = from(puck);
  const at = (n: number) => ({ clientX: start.clientX + step.x * n, clientY: start.clientY + step.y * n });
  await userEvent.pointer({ keys: '[MouseLeft>]', target: puck, coords: at(0) });
  for (const n of [1, 2, 3, 4]) {
    await frame();
    await userEvent.pointer({ target: puck, coords: at(n) });
  }
  await userEvent.pointer({ keys: '[/MouseLeft]', target: puck, coords: at(4) });
}

/** The puck at Rest at the left of the stage, with the three docks and their capture radius. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const puck = canvas.getByRole('img', { name: 'Puck' });
    await expect(positionOf(puck)).toEqual(START);
    await expect(canvas.getByRole('status')).toHaveTextContent('Throw the puck at a dock');
  },
};

/**
 * Throw the puck up and to the right, aimed just below the top dock: it Coasts, passes within
 * the capture radius, and curves into the dock with no jump in position or speed, instead of
 * gliding on past it.
 */
export const Capture: Story = {
  play: async ({ canvas, userEvent }) => {
    const puck = canvas.getByRole('img', { name: 'Puck' });
    await fling(puck, userEvent, { x: 24, y: -10 });
    const samples = await path(puck);
    await expect(restOf(samples)).toEqual({ x: top.x, y: top.y });
    await expect(canvas.getByRole('status')).toHaveTextContent('Docked in Top');
    // Continuous: it never moves faster than it was thrown, as a jump into the dock would.
    const speed = speeds(samples);
    const thrown = Math.max(...speed.slice(0, 3));
    for (const s of speed) await expect(s).toBeLessThanOrEqual(thrown * 1.2);
  },
};

/**
 * Drag the puck to just outside the right dock's reach, hold it still, and nudge it toward the
 * dock: it drifts in slowly, and the dock draws it in at about the speed it arrived with, rather
 * than yanking it forward the way a spring stiff enough for a hard throw would.
 */
export const SlowDrift: Story = {
  play: async ({ canvas, userEvent }) => {
    const puck = canvas.getByRole('img', { name: 'Puck' });
    const start = from(puck);
    // Where the puck is held: 70 px left of the dock, outside its reach.
    const held = right.x - CAPTURE_RADIUS - 14 - START.x;
    await userEvent.pointer({ keys: '[MouseLeft>]', target: puck, coords: start });
    for (let n = 1; n <= 8; n++) {
      await frame();
      await userEvent.pointer({ target: puck, coords: { ...start, clientX: start.clientX + (held * n) / 8 } });
    }
    // Still for longer than the velocity tracker looks back, so only the nudge counts.
    for (let i = 0; i < 10; i++) await frame();
    for (let n = 1; n <= 4; n++) {
      await frame();
      await userEvent.pointer({ target: puck, coords: { ...start, clientX: start.clientX + held + n } });
    }
    await userEvent.pointer({ keys: '[/MouseLeft]', target: puck, coords: { ...start, clientX: start.clientX + held + 4 } });

    const samples = await path(puck);
    await expect(restOf(samples)).toEqual({ x: right.x, y: right.y });
    await expect(canvas.getByRole('status')).toHaveTextContent('Docked in Right');
    const speed = speeds(samples);
    const captured = samples.findIndex((p) => Math.hypot(p.x - right.x, p.y - right.y) <= CAPTURE_RADIUS);
    // The speed it drifted in at: its average over the frames before it came within reach,
    // leaving out the first, whose position is read a frame before its time.
    const before = samples[Math.max(1, captured - 4)];
    const at = samples[captured];
    const arrived = (1000 * Math.hypot(at.x - before.x, at.y - before.y)) / (at.time - before.time);
    await expect(arrived).toBeLessThan(200);
    for (const s of speed.slice(captured)) await expect(s).toBeLessThanOrEqual(arrived * 1.5 + 20);
  },
};

/**
 * Throw the puck straight down, where there is no dock: it Coasts to the bottom edge and
 * springs back to its bound there, and no dock captures it.
 */
export const Miss: Story = {
  play: async ({ canvas, userEvent }) => {
    const puck = canvas.getByRole('img', { name: 'Puck' });
    await fling(puck, userEvent, { x: 0, y: 24 });
    const samples = await path(puck);
    await expect(Math.max(...samples.map((p) => p.y))).toBeGreaterThan(BOUNDS.y.max);
    await expect(restOf(samples)).toEqual({ x: START.x, y: BOUNDS.y.max });
    await expect(canvas.getByRole('status')).toHaveTextContent('Missed: no dock in reach');
  },
};

/**
 * Throw the puck at the top dock, and press it while it curves in: it is caught, stops under
 * the pointer and stays there while held. Let go without a throw and it stays where it was
 * caught: a capture holds for one throw only.
 */
export const CatchDuringCapture: Story = {
  name: 'Catch during capture',
  play: async ({ canvas, userEvent }) => {
    const puck = canvas.getByRole('img', { name: 'Puck' });
    const status = canvas.getByRole('status');
    await fling(puck, userEvent, { x: 24, y: -10 });
    const started = performance.now();
    while (!status.textContent?.startsWith('Captured')) {
      if (performance.now() - started > 2000) throw new Error(`Never captured: ${status.textContent}`);
      await frame();
    }
    const caughtAt = from(puck);
    await userEvent.pointer({ keys: '[MouseLeft>]', target: puck, coords: caughtAt });
    await expect(status).toHaveTextContent('Caught');
    await frame();
    const held = positionOf(puck);
    await expect(held).not.toEqual({ x: top.x, y: top.y });
    for (let i = 0; i < 10; i++) await frame();
    await expect(positionOf(puck)).toEqual(held);
    await userEvent.pointer({ keys: '[/MouseLeft]', target: puck, coords: caughtAt });
    await expect(restOf(await path(puck))).toEqual(held);
    await expect(status).toHaveTextContent('Caught');
  },
};
