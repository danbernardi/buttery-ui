import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { ExpandingPanel } from './ExpandingPanel';
import { START_LINES } from './expandingPanelLayout';
import { editablePhysics, frame } from './storyHelpers';

const meta = {
  component: ExpandingPanel,
  parameters: { layout: 'centered' },
  // The component's default, filled in so the control starts editable.
  args: { setting: editablePhysics('smooth') },
  argTypes: { setting: { control: 'object' } },
} satisfies Meta<typeof ExpandingPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

/** Faster than the panel's spring grows or shrinks it, in px per second; a jump of even one line goes faster. */
const MAX_SPEED = 1500;

/** The panel's drawn height, and the natural height of the list inside it. */
const panel = (canvas: Canvas) => canvas.getByRole('region', { name: 'Delivery and returns', hidden: true });
const drawnHeight = (canvas: Canvas) => panel(canvas).getBoundingClientRect().height;
const contentHeight = (canvas: Canvas) => canvas.getByRole('list', { name: 'Lines', hidden: true }).offsetHeight;

/** The panel's height in one frame, and that frame's time in ms. */
interface Sample {
  time: number;
  height: number;
}

/** Waits for the next frame, and returns the panel's height in it. */
const sample = async (canvas: Canvas): Promise<Sample> => ({ time: await frame(), height: drawnHeight(canvas) });

/** Records the panel's height each frame until it hasn't changed for several frames, which only happens at Rest. */
async function untilRest(canvas: Canvas, timeout = 4000) {
  const started = performance.now();
  const samples = [await sample(canvas)];
  let still = 0;
  while (still < 5) {
    if (performance.now() - started > timeout) throw new Error('Gave up waiting for Rest');
    const now = await sample(canvas);
    still = now.height === samples[samples.length - 1].height ? still + 1 : 0;
    samples.push(now);
  }
  return samples;
}

/** The fastest the panel's height changed between two frames in a row, in px per second. */
const topSpeed = (samples: Sample[]) =>
  Math.max(...samples.slice(1).map((now, i) => (1000 * Math.abs(now.height - samples[i].height)) / (now.time - samples[i].time)));

/** The panel closed, at Rest at a height of zero, its content out of reach. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Delivery and returns' })).toHaveAttribute('aria-expanded', 'false');
    await expect(drawnHeight(canvas)).toBe(0);
    await expect(panel(canvas)).toHaveAttribute('inert');
    await expect(canvas.getAllByRole('listitem', { hidden: true })).toHaveLength(START_LINES);
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};

/** Opening springs the panel from zero to the height of its content, with no jump. */
export const Open: Story = {
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('button', { name: 'Delivery and returns' });
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('status')).toHaveTextContent('Moving');
    const samples = await untilRest(canvas);
    await expect(samples.some(({ height }) => height > 0 && height < contentHeight(canvas))).toBe(true);
    await expect(topSpeed(samples)).toBeLessThan(MAX_SPEED);
    await expect(drawnHeight(canvas)).toBeCloseTo(contentHeight(canvas), 0);
    await expect(panel(canvas)).not.toHaveAttribute('inert');
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};

/**
 * Add lines while the panel is still opening: its content grows under it, and it carries on
 * from where it is, at the speed it is going, to the new height.
 */
export const ResizeMidFlight: Story = {
  name: 'Resize mid-flight',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Delivery and returns' }));
    const first: Sample[] = [];
    for (let i = 0; i < 6; i++) first.push(await sample(canvas));
    const before = contentHeight(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Add a line' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Add a line' }));
    await expect(contentHeight(canvas)).toBeGreaterThan(before);
    const second = await untilRest(canvas);
    await expect(topSpeed([...first, ...second])).toBeLessThan(MAX_SPEED);
    await expect(drawnHeight(canvas)).toBeCloseTo(contentHeight(canvas), 0);
    await expect(canvas.getByRole('status')).toHaveTextContent('At Rest');
  },
};

/** Remove a line once the panel is open: it springs down to its content's new height. */
export const RemoveALine: Story = {
  name: 'Remove a line',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Delivery and returns' }));
    await untilRest(canvas);
    const open = drawnHeight(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove a line' }));
    await expect(canvas.getByRole('button', { name: 'Remove a line' })).toBeDisabled();
    const samples = await untilRest(canvas);
    await expect(topSpeed(samples)).toBeLessThan(MAX_SPEED);
    await expect(drawnHeight(canvas)).toBeLessThan(open);
    await expect(drawnHeight(canvas)).toBeCloseTo(contentHeight(canvas), 0);
  },
};

/** Close the panel while it is still opening: it turns back from where it is, and closes. */
export const CloseMidFlight: Story = {
  name: 'Close mid-flight',
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('button', { name: 'Delivery and returns' });
    await userEvent.click(toggle);
    const first: Sample[] = [];
    for (let i = 0; i < 6; i++) first.push(await sample(canvas));
    const reached = drawnHeight(canvas);
    await expect(reached).toBeGreaterThan(0);
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const second = await untilRest(canvas);
    await expect(topSpeed([...first, ...second])).toBeLessThan(MAX_SPEED);
    // The last fraction of a px it moves doesn't show, so wait for the Spring's own Rest.
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('At Rest'));
    await expect(drawnHeight(canvas)).toBe(0);
  },
};

/** Lines added while the panel is closed don't open it; it opens to their full height. */
export const AddWhileClosed: Story = {
  name: 'Add while closed',
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add a line' }));
    await untilRest(canvas);
    await expect(drawnHeight(canvas)).toBe(0);
    await userEvent.click(canvas.getByRole('button', { name: 'Delivery and returns' }));
    await untilRest(canvas);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(START_LINES + 1);
    await expect(drawnHeight(canvas)).toBeCloseTo(contentHeight(canvas), 0);
  },
};
