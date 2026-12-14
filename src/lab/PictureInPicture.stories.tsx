import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { PictureInPicture } from './PictureInPicture';
import { CORNERS, readPosition, type Point } from './pictureInPictureLayout';

const meta = {
  component: PictureInPicture,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof PictureInPicture>;

export default meta;
type Story = StoryObj<typeof meta>;

const [topLeft, topRight, bottomRight] = CORNERS;

const frame = () => new Promise(requestAnimationFrame);

/** Where the window is drawn. */
const positionOf = (win: HTMLElement) => readPosition(win.style.transform);

/**
 * Waits until the window has been drawn the same for several frames in a row, which only
 * happens at Rest, and returns where it rests.
 */
async function rest(win: HTMLElement, timeout = 4000): Promise<Point> {
  const started = performance.now();
  let still = 0;
  let last = win.style.transform;
  while (still < 5) {
    if (performance.now() - started > timeout) throw new Error(`Gave up waiting for Rest at ${win.style.transform}`);
    await frame();
    still = win.style.transform === last ? still + 1 : 0;
    last = win.style.transform;
  }
  return positionOf(win);
}

/** Client coordinates `dx`, `dy` px from the middle of `el`. */
function from(el: HTMLElement, dx = 0, dy = 0) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { clientX: left + width / 2 + dx, clientY: top + height / 2 + dy };
}

/** The window docked in the bottom-right corner. */
export const Default: Story = {
  play: async ({ canvas }) => {
    const win = canvas.getByRole('img', { name: 'Picture-in-picture window' });
    await expect(positionOf(win)).toEqual(bottomRight);
  },
};

/**
 * Drag the window most of the way to the top left, hold it still, and let go: with no throw, it
 * docks in the corner nearest to where it was let go.
 */
export const Drag: Story = {
  play: async ({ canvas, userEvent }) => {
    const win = canvas.getByRole('img', { name: 'Picture-in-picture window' });
    const start = from(win);
    const at = (dx: number, dy: number) => ({ clientX: start.clientX + dx, clientY: start.clientY + dy });
    await userEvent.pointer({ keys: '[MouseLeft>]', target: win, coords: at(0, 0) });
    for (const step of [1, 2, 3, 4]) {
      await frame();
      await userEvent.pointer({ target: win, coords: at(-80 * step, -50 * step) });
    }
    // The window follows the pointer exactly; `draw` writes it on the next frame.
    await frame();
    await expect(positionOf(win)).toEqual({ x: bottomRight.x - 320, y: bottomRight.y - 200 });
    // Held still for longer than the velocity window: a Release with no throw.
    await new Promise((resolve) => setTimeout(resolve, 150));
    await userEvent.pointer({ keys: '[/MouseLeft]', target: win, coords: at(-320, -200) });
    await expect(await rest(win)).toEqual(topLeft);
  },
};

/**
 * Flick the window a short way up and let go while it is still moving: it travelled only a few
 * px, but a flick advances at least one corner, so it docks in the top right.
 */
export const Flick: Story = {
  play: async ({ canvas, userEvent }) => {
    const win = canvas.getByRole('img', { name: 'Picture-in-picture window' });
    const start = from(win);
    const at = (dy: number) => ({ clientX: start.clientX, clientY: start.clientY + dy });
    await userEvent.pointer({ keys: '[MouseLeft>]', target: win, coords: at(0) });
    for (const dy of [-15, -30, -45]) {
      await frame();
      await userEvent.pointer({ target: win, coords: at(dy) });
    }
    await userEvent.pointer({ keys: '[/MouseLeft]', target: win, coords: at(-45) });
    await expect(await rest(win)).toEqual(topRight);
  },
};

/**
 * Past the corners the window resists: dragged 200 px beyond the right edge, it goes only part
 * of the way, and springs back into its corner on Release.
 */
export const RubberBand: Story = {
  play: async ({ canvas, userEvent }) => {
    const win = canvas.getByRole('img', { name: 'Picture-in-picture window' });
    const start = from(win);
    const at = (dx: number) => ({ clientX: start.clientX + dx, clientY: start.clientY });
    await userEvent.pointer({ keys: '[MouseLeft>]', target: win, coords: at(0) });
    for (const dx of [100, 200]) {
      await frame();
      await userEvent.pointer({ target: win, coords: at(dx) });
    }
    await frame();
    const { x } = positionOf(win);
    await expect(x).toBeGreaterThan(bottomRight.x);
    await expect(x).toBeLessThan(bottomRight.x + 80);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await userEvent.pointer({ keys: '[/MouseLeft]', target: win, coords: at(200) });
    await expect(await rest(win)).toEqual(bottomRight);
  },
};

/**
 * "Next corner" sends the window clockwise, to the bottom left. Press it on the way and it is
 * caught: it stops under the pointer and stays there while held. Let go and it docks in the
 * corner nearest to where it was caught.
 */
export const Catch: Story = {
  play: async ({ canvas, userEvent }) => {
    const win = canvas.getByRole('img', { name: 'Picture-in-picture window' });
    await userEvent.click(canvas.getByRole('button', { name: 'Next corner' }));
    for (let i = 0; i < 6; i++) await frame();
    const caughtAt = from(win);
    await userEvent.pointer({ keys: '[MouseLeft>]', target: win, coords: caughtAt });
    await frame();
    const held = positionOf(win);
    await expect(held.x).toBeLessThan(bottomRight.x);
    for (let i = 0; i < 10; i++) await frame();
    await expect(positionOf(win)).toEqual(held);
    await userEvent.pointer({ keys: '[/MouseLeft]', target: win, coords: caughtAt });
    const docked = await rest(win);
    await expect(CORNERS).toContainEqual(docked);
    await expect(docked.y).toBe(bottomRight.y);
  },
};

/** "Next corner" moves the window clockwise, one corner per click, with no pointer at all. */
export const NextCorner: Story = {
  play: async ({ canvas, userEvent }) => {
    const win = canvas.getByRole('img', { name: 'Picture-in-picture window' });
    const next = canvas.getByRole('button', { name: 'Next corner' });
    await userEvent.click(next);
    await expect(await rest(win)).toEqual(CORNERS[3]);
    await userEvent.click(next);
    await expect(await rest(win)).toEqual(topLeft);
  },
};
