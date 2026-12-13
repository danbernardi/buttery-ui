import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { InterruptTest } from './InterruptTest';
import { springs } from '../motion';

const meta = {
  component: InterruptTest,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof InterruptTest>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The thesis demo. CSS has a hard corner at the click; the spring carries its momentum through. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /interrupt both/i }));
    // Clicked twice: both end back where they started.
    await new Promise((r) => setTimeout(r, 200));
    await expect(canvas.getByRole('switch', { name: 'CSS transition switch' })).toHaveAttribute('aria-checked', 'false');
    await expect(canvas.getByRole('switch', { name: 'Buttery spring switch' })).toHaveAttribute('aria-checked', 'false');
  },
};

/** Room temperature: one gentle overshoot. */
export const RoomTemp: Story = {
  args: { spring: springs.roomTemp },
};

/** Fridge: no overshoot, but still continuous. Even the calm setting beats CSS on interrupts. */
export const Fridge: Story = {
  args: { spring: springs.fridge },
};

/** A later interrupt, closer to the end of the CSS transition. */
export const LateInterrupt: Story = {
  args: { interruptAfter: 220 },
};
