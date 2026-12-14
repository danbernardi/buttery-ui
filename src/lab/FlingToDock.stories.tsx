import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { FlingToDock } from './FlingToDock';
import { BOUNDS, DOCKS, START, readPosition, type Point } from './flingToDockLayout';

const meta = {
  component: FlingToDock,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof FlingToDock>;

export default meta;
type Story = StoryObj<typeof meta>;

const [top] = DOCKS;

/** Waits for the next frame; resolves with its time, in ms. */
const frame = () => new Promise<number>(requestAnimationFrame);

/** Where the puck is drawn. */
const positionOf = (puck: HTMLElement) => readPosition(puck.style.transform);

/** Where the puck was drawn in one frame, and that frame's time in ms. */
interface Sample extends Point {
  time: number;
}

/**
 * Records where the puck is drawn every frame until it has been drawn the same for several
 * frames in a row, which only happens at Rest. Returns the path, ending where it rests.
 */
async function path(puck: HTMLElement, timeout = 4000): Promise<Sample[]> {
  const started = performance.now();
  const samples = [{ ...positionOf(puck), time: await frame() }];
  let still = 0;
  while (still < 5) {
    if (performance.now() - started > timeout) throw new Error(`Gave up waiting for Rest at ${puck.style.transform}`);
    const time = await frame();
    const last = samples[samples.length - 1];
    const now = positionOf(puck);
    still = now.x === last.x && now.y === last.y ? still + 1 : 0;
    samples.push({ ...now, time });
  }
  return samples;
}

/** The puck's speed, in px per second, between each pair of frames of `samples`. */
const speeds = (samples: Sample[]) =>
  samples.slice(1).map((s, i) => {
    const prev = samples[i];
    return (1000 * Math.hypot(s.x - prev.x, s.y - prev.y)) / (s.time - prev.time);
  });

const restOf = (samples: Sample[]): Point => {
  const { x, y } = samples[samples.length - 1];
  return { x, y };
};

/** Client coordinates `dx`, `dy` px from the middle of `el`. */
function from(el: HTMLElement, dx = 0, dy = 0) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { clientX: left + width / 2 + dx, clientY: top + height / 2 + dy };
}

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
