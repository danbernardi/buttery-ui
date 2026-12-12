import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { Slider } from './Slider';
import { ButteryProvider } from '../../motion';

const meta = {
  component: Slider,
  parameters: { layout: 'centered' },
  args: { label: 'Volume', defaultValue: [40], onValueChange: fn(), onValueCommit: fn() },
  render: (args) => (
    <div className="w-80 pt-8">
      <Slider {...args} />
    </div>
  ),
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Drag the thumb, click the track to glide there, or pull past either end to feel it rubber-band. */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const thumb = canvas.getByRole('slider', { name: 'Volume' });
    await expect(thumb).toHaveAttribute('aria-valuenow', '40');
    await userEvent.click(thumb);
    await userEvent.keyboard('{ArrowRight}');
    await expect(thumb).toHaveAttribute('aria-valuenow', '41');
    await expect(args.onValueChange).toHaveBeenLastCalledWith([41]);
  },
};

/** Arrow keys step, Page Up/Down jump by tenths, Home/End go to the ends. The thumb glides each time. */
export const Keyboard: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const thumb = canvas.getByRole('slider', { name: 'Volume' });
    await userEvent.tab();
    await expect(thumb).toHaveFocus();
    await userEvent.keyboard('{End}');
    await expect(thumb).toHaveAttribute('aria-valuenow', '100');
    await userEvent.keyboard('{PageDown}');
    await expect(thumb).toHaveAttribute('aria-valuenow', '90');
    await userEvent.keyboard('{Home}');
    await expect(thumb).toHaveAttribute('aria-valuenow', '0');
    await expect(args.onValueCommit).toHaveBeenCalled();
    // Keyboard focus shows the value bubble.
    await waitFor(() => expect(Number(canvas.getByText('0').style.opacity)).toBeGreaterThan(0.9));
  },
};

/** With a coarse step the thumb snaps between detents, springing into each one. */
export const Stepped: Story = {
  args: { label: 'Rating', step: 25, defaultValue: [50], formatValue: (v: number) => `${v}%` },
  play: async ({ canvas, userEvent }) => {
    const thumb = canvas.getByRole('slider', { name: 'Rating' });
    await userEvent.click(thumb);
    await userEvent.keyboard('{ArrowRight}');
    await expect(thumb).toHaveAttribute('aria-valuenow', '75');
  },
};

/** Two thumbs: the fill spans between them. */
export const Range: Story = {
  args: { label: 'Price', defaultValue: [20, 80], minStepsBetweenThumbs: 5, formatValue: (v: number) => `$${v}` },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('slider', { name: 'Price minimum' })).toHaveAttribute('aria-valuenow', '20');
    await expect(canvas.getByRole('slider', { name: 'Price maximum' })).toHaveAttribute('aria-valuenow', '80');
  },
};

/** The value bubble stays visible. */
export const AlwaysShowValue: Story = {
  args: { showValue: 'always', formatValue: (v: number) => `${v}%` },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('slider', { name: 'Volume' })).toHaveAttribute('data-disabled');
  },
};

/** Cold butter: no stretch, no wobble, no overshoot. */
export const ReducedMotion: Story = {
  render: (args) => (
    <ButteryProvider reducedMotion="always">
      <div className="w-80 pt-8">
        <Slider {...args} />
      </div>
    </ButteryProvider>
  ),
};
