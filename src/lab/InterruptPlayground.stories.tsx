import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { InterruptPlayground } from './InterruptPlayground';

const meta = {
  component: InterruptPlayground,
  parameters: { layout: 'centered' },
} satisfies Meta<typeof InterruptPlayground>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Click to send the dot somewhere, click again mid-flight. Runs on `@buttery-ui/motion`'s
 * public API only. The play function sets a Target, Retargets it 150ms in, and checks the
 * dot comes to Rest at the second Target.
 */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByTestId('dot');
    await userEvent.click(canvas.getByRole('button', { name: /interrupt at/i }));
    // 640 × 360 playground: the second Target is (580, 300).
    await waitFor(
      () => {
        expect(dot.dataset.x).toBe('580.0');
        expect(dot.dataset.y).toBe('300.0');
      },
      { timeout: 4000 },
    );
  },
};

/** Overdamped: no overshoot, but a Retarget still bends the path instead of turning a corner. */
export const NoOvershoot: Story = {
  args: { setting: { stiffness: 700, damping: 55 } },
};

/** A heavy dot: momentum carries it a long way past the point where you interrupt it. */
export const Heavy: Story = {
  args: { setting: { stiffness: 200, damping: 10, mass: 3 } },
};

/** An interrupt late in the motion, when the dot is already near its first Target. */
export const LateInterrupt: Story = {
  args: { interruptAfter: 400 },
};

/** Reset Jumps the dot back to the center with no motion, and cancels a pending interrupt. */
export const ResetJumps: Story = {
  play: async ({ canvas, userEvent }) => {
    const dot = canvas.getByTestId('dot');
    await userEvent.click(canvas.getByRole('button', { name: /interrupt at/i }));
    await userEvent.click(canvas.getByRole('button', { name: 'Reset' }));
    await expect(dot.style.transform).toBe('translate(320px, 180px)');
    // Still there after the interrupt would have fired.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(dot.style.transform).toBe('translate(320px, 180px)');
  },
};
