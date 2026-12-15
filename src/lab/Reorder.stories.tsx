import type { Meta, StoryObj } from '@storybook/react-vite';
import { UPDATE_STORY_ARGS } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';
import { expect } from 'storybook/test';
import { Reorder } from './Reorder';
import { ITEMS } from './reorderLayout';
import { editablePhysics, frame } from './storyHelpers';

const meta = {
  component: Reorder,
  parameters: { layout: 'centered' },
  // The component's default, filled in so the control starts editable.
  args: { setting: editablePhysics('smooth') },
  argTypes: { setting: { control: 'object' } },
} satisfies Meta<typeof Reorder>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

/** Faster than any card's spring moves it, in px per second; only a jump would go faster. */
const MAX_SPEED = 3000;

/** The cards, by name. */
const cards = (canvas: Canvas) => new Map(ITEMS.map(({ name }) => [name, canvas.getByText(name)]));

/** Where each card is drawn on screen, by name: the top of its box, transform included. */
const tops = (canvas: Canvas) =>
  Object.fromEntries([...cards(canvas)].map(([name, el]) => [name, el.getBoundingClientRect().top]));

/** The card names from top to bottom, as they are drawn. */
const drawnOrder = (canvas: Canvas) =>
  Object.entries(tops(canvas))
    .sort(([, a], [, b]) => a - b)
    .map(([name]) => name);

/** Where every card is drawn in one frame, and that frame's time in ms. */
interface Sample {
  time: number;
  tops: Record<string, number>;
}

/** Waits for the next frame, and returns where every card is drawn in it. */
const sample = async (canvas: Canvas): Promise<Sample> => ({ time: await frame(), tops: tops(canvas) });

/**
 * Records where every card is drawn each frame until none has moved for several frames, which
 * only happens at Rest. Returns one Sample per frame.
 */
async function untilRest(canvas: Canvas, timeout = 4000) {
  const started = performance.now();
  const samples = [await sample(canvas)];
  let still = 0;
  while (still < 5) {
    if (performance.now() - started > timeout) throw new Error('Gave up waiting for Rest');
    const now = await sample(canvas);
    const last = samples[samples.length - 1];
    still = ITEMS.every(({ name }) => now.tops[name] === last.tops[name]) ? still + 1 : 0;
    samples.push(now);
  }
  return samples;
}

/**
 * The fastest any card moved between two frames in a row, in px per second. A card that jumps
 * to its new place, even a short way, moves many times faster than any spring takes it.
 */
const topSpeed = (samples: Sample[]) =>
  Math.max(
    ...samples
      .slice(1)
      .flatMap((now, i) =>
        ITEMS.map(({ name }) => (1000 * Math.abs(now.tops[name] - samples[i].tops[name])) / (now.time - samples[i].time)),
      ),
  );

/** The five cards at Rest, in order, each drawn in its own layout box. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(drawnOrder(canvas)).toEqual(['One', 'Two', 'Three', 'Four', 'Five']);
    for (const el of cards(canvas).values()) await expect(el.style.transform).toBe('');
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};

/**
 * "Reverse" reorders the list in the DOM at once, but every card is first drawn where it was,
 * then springs to its new place.
 */
export const Reverse: Story = {
  play: async ({ canvas, userEvent }) => {
    const before = tops(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Reverse' }));
    await expect(canvas.getByRole('status')).toHaveTextContent('Moving');
    // Before any frame has run, nothing has jumped to its new place.
    for (const [name, top] of Object.entries(tops(canvas))) await expect(top).toBeCloseTo(before[name], 0);
    await untilRest(canvas);
    await expect(drawnOrder(canvas)).toEqual(['Five', 'Four', 'Three', 'Two', 'One']);
    for (const el of cards(canvas).values()) await expect(el.style.transform).toBe('');
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};

/**
 * Move the first card to the end, then reverse the list while "One" is still on its way down:
 * it carries on down for a moment with the speed it had, then turns back up to the top, with no
 * jump anywhere in the list.
 */
export const ReorderMidFlight: Story = {
  name: 'Reorder mid-flight',
  play: async ({ canvas, userEvent }) => {
    const one = canvas.getByText('One');
    await userEvent.click(canvas.getByRole('button', { name: 'Move first to last' }));
    const start = one.getBoundingClientRect().top;
    const first: Sample[] = [];
    for (let i = 0; i < 6; i++) first.push(await sample(canvas));
    const heading = one.getBoundingClientRect().top;
    await expect(heading).toBeGreaterThan(start);

    await userEvent.click(canvas.getByRole('button', { name: 'Reverse' }));
    const second = await untilRest(canvas);
    // Still heading down in the frame right after the Reverse: the velocity carried over.
    await expect(second[0].tops.One).toBeGreaterThan(heading);
    // No card ever jumps.
    await expect(topSpeed([...first, ...second])).toBeLessThan(MAX_SPEED);
    await expect(drawnOrder(canvas)).toEqual(['One', 'Five', 'Four', 'Three', 'Two']);
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};

/**
 * "Keep shuffling" shuffles the list faster than a move can come to Rest, so every shuffle lands
 * mid-flight. The cards never jump, and once it is turned off they come to Rest in the last order.
 */
export const KeepShuffling: Story = {
  name: 'Keep shuffling',
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('button', { name: 'Keep shuffling' });
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const frames: Sample[] = [];
    for (let i = 0; i < 70; i++) frames.push(await sample(canvas));
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    frames.push(...(await untilRest(canvas)));
    await expect(topSpeed(frames)).toBeLessThan(MAX_SPEED);
    // At Rest, each card is drawn in its layout box, in the order of the list.
    const listed = canvas.getAllByRole('listitem').map((el) => el.textContent);
    await expect(drawnOrder(canvas)).toEqual(listed);
    for (const el of cards(canvas).values()) await expect(el.style.transform).toBe('');
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};

/**
 * Change the setting while every card is on its way: each carries on from where it is, at the
 * speed it is going, under the new setting. Nothing snaps into place.
 */
export const ChangeSettingMidFlight: Story = {
  name: 'Change setting mid-flight',
  play: async ({ canvas, userEvent, id }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Reverse' }));
    const frames: Sample[] = [];
    for (let i = 0; i < 6; i++) frames.push(await sample(canvas));
    addons.getChannel().emit(UPDATE_STORY_ARGS, { storyId: id, updatedArgs: { setting: editablePhysics('gentle') } });
    frames.push(...(await untilRest(canvas)));
    await expect(topSpeed(frames)).toBeLessThan(MAX_SPEED);
    await expect(drawnOrder(canvas)).toEqual(['Five', 'Four', 'Three', 'Two', 'One']);
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};
