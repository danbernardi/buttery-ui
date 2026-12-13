import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { Switch } from './Switch';
import { ButteryProvider, springs } from '../../motion';

const meta = {
  component: Switch,
  parameters: { layout: 'centered' },
  args: {
    'aria-label': 'Airplane mode',
    onCheckedChange: fn(),
  },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Squash and stretch: the thumb elongates with velocity, recovers as it settles. Click fast to interrupt. */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const toggle = canvas.getByRole('switch', { name: 'Airplane mode' });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(args.onCheckedChange).toHaveBeenCalledWith(true);
  },
};

export const Checked: Story = {
  args: { defaultChecked: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('switch')).toBeDisabled();
    await expect(args.onCheckedChange).not.toHaveBeenCalled();
  },
};

/** The same switch with the stretch turned off: just the spring. */
export const NoStretch: Story = {
  args: { stretch: 0 },
};

/** Skinned: className is the off color, fillClassName the on color, thumbClassName the thumb. */
export const CustomColors: Story = {
  args: {
    className: 'bg-slate-700',
    fillClassName: 'bg-teal-500',
    thumbClassName: 'bg-slate-50',
    defaultChecked: true,
  },
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('switch');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
  },
};

/** Tune by feel: edit the spring object in Controls. */
export const Playground: Story = {
  args: { spring: { stiffness: 300, damping: 14, mass: 1 }, stretch: 0.035, maxStretch: 1.45 },
};

/** Every temperature side by side. Click each to feel the difference. */
export const Temperatures: Story = {
  render: (args) => (
    <div className="grid grid-cols-[auto_auto] items-center gap-x-6 gap-y-4 text-sm">
      {(Object.keys(springs) as (keyof typeof springs)[]).map((name) => (
        <div key={name} className="contents">
          <code>springs.{name}</code>
          <Switch {...args} aria-label={name} spring={springs[name]} />
        </div>
      ))}
    </div>
  ),
};

/** Cold butter mode: every spring resolves to springs.fridge and stretch is off. State changes still read. */
export const ReducedMotion: Story = {
  decorators: [(Story) => <ButteryProvider reducedMotion="always"><Story /></ButteryProvider>],
  play: async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole('switch');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  },
};
