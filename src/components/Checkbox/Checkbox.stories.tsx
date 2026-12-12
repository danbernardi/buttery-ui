import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { Checkbox, type CheckedState } from './Checkbox';
import { ButteryProvider } from '../../motion';

const meta = {
  component: Checkbox,
  parameters: { layout: 'centered' },
  args: { children: 'Email me about new components', onCheckedChange: fn() },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Click the box or the label. The fill springs in, then the check draws left to right. */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const box = canvas.getByRole('checkbox', { name: 'Email me about new components' });
    await expect(box).not.toBeChecked();
    await userEvent.click(canvas.getByText('Email me about new components'));
    await expect(box).toBeChecked();
    await expect(args.onCheckedChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(box);
    await expect(box).not.toBeChecked();
  },
};

export const Checked: Story = {
  args: { defaultChecked: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox')).toBeChecked();
  },
};

/** Space toggles it from the keyboard. */
export const Keyboard: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.tab();
    await expect(canvas.getByRole('checkbox')).toHaveFocus();
    await userEvent.keyboard(' ');
    await expect(canvas.getByRole('checkbox')).toBeChecked();
    await expect(args.onCheckedChange).toHaveBeenCalledWith(true);
  },
};

export const WithDescription: Story = {
  args: {
    children: 'Reduce motion',
    description: 'Springs settle without overshoot. Things still move, just calmly.',
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox', { name: 'Reduce motion' })).toHaveAccessibleDescription(
      'Springs settle without overshoot. Things still move, just calmly.',
    );
  },
};

function SelectAll() {
  const items = ['Switch', 'Tabs', 'Carousel', 'Sheet'];
  const [picked, setPicked] = useState<string[]>(['Tabs']);
  const all: CheckedState = picked.length === items.length ? true : picked.length ? 'indeterminate' : false;
  return (
    <div className="flex flex-col gap-3">
      <Checkbox checked={all} onCheckedChange={() => setPicked(all === true ? [] : items)}>
        All components
      </Checkbox>
      <div className="ml-8 flex flex-col gap-3">
        {items.map((item) => (
          <Checkbox
            key={item}
            checked={picked.includes(item)}
            onCheckedChange={(on) => setPicked((p) => (on ? [...p, item] : p.filter((x) => x !== item)))}
          >
            {item}
          </Checkbox>
        ))}
      </div>
    </div>
  );
}

/** A parent shows a dash when some, not all, children are checked. */
export const Indeterminate: Story = {
  render: () => <SelectAll />,
  play: async ({ canvas, userEvent }) => {
    const parent = canvas.getByRole('checkbox', { name: 'All components' });
    await expect(parent).toHaveAttribute('aria-checked', 'mixed');
    await userEvent.click(parent);
    await expect(parent).toBeChecked();
    await expect(canvas.getByRole('checkbox', { name: 'Sheet' })).toBeChecked();
  },
};

export const Disabled: Story = {
  args: { disabled: true, defaultChecked: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox')).toBeDisabled();
  },
};

/** Cold butter: no squish, no overshoot. */
export const ReducedMotion: Story = {
  render: (args) => (
    <ButteryProvider reducedMotion="always">
      <Checkbox {...args} />
    </ButteryProvider>
  ),
};
