import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { RadioGroup, RadioGroupItem } from './RadioGroup';
import { ButteryProvider } from '../../motion';

const plans = [
  { value: 'starter', label: 'Starter', description: 'One project, community support' },
  { value: 'pro', label: 'Pro', description: 'Unlimited projects, priority support' },
  { value: 'team', label: 'Team', description: 'Shared workspaces and roles' },
  { value: 'enterprise', label: 'Enterprise', description: 'SSO, audit logs, a named contact' },
];

const meta = {
  component: RadioGroup,
  parameters: { layout: 'centered' },
  args: { label: 'Plan', defaultValue: 'pro', onValueChange: fn(), children: null },
  render: (args) => (
    <RadioGroup {...args}>
      {plans.map((p) => (
        <RadioGroupItem key={p.value} value={p.value} description={p.description}>
          {p.label}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  ),
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pick an option: the dot travels there, stretching along the way. Try jumping from first to last. */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('radio', { name: 'Pro' })).toBeChecked();
    await userEvent.click(canvas.getByText('Enterprise'));
    await expect(canvas.getByRole('radio', { name: 'Enterprise' })).toBeChecked();
    await expect(args.onValueChange).toHaveBeenLastCalledWith('enterprise');
  },
};

/** Arrow keys move the selection; the dot follows. */
export const Keyboard: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    await expect(canvas.getByRole('radio', { name: 'Pro' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(canvas.getByRole('radio', { name: 'Team' })).toBeChecked();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    await expect(canvas.getByRole('radio', { name: 'Starter' })).toBeChecked();
  },
};

/** Nothing picked yet: the first choice pops the dot in where it lands. */
export const NoSelection: Story = {
  args: { defaultValue: undefined },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryAllByRole('radio', { checked: true })).toHaveLength(0);
    await userEvent.click(canvas.getByText('Team'));
    await expect(canvas.getByRole('radio', { name: 'Team' })).toBeChecked();
  },
};

/** Side by side; the dot travels horizontally. */
export const Horizontal: Story = {
  args: { label: 'Size', orientation: 'horizontal', defaultValue: 'm' },
  render: (args) => (
    <RadioGroup {...args}>
      {['XS', 'S', 'M', 'L', 'XL'].map((s) => (
        <RadioGroupItem key={s} value={s.toLowerCase()}>
          {s}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('XL'));
    await expect(canvas.getByRole('radio', { name: 'XL' })).toBeChecked();
  },
};

/** One option unavailable. Arrow keys skip it. */
export const DisabledItem: Story = {
  render: (args) => (
    <RadioGroup {...args}>
      {plans.map((p) => (
        <RadioGroupItem key={p.value} value={p.value} description={p.description} disabled={p.value === 'team'}>
          {p.label}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Team' })).toBeDisabled();
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    for (const radio of canvas.getAllByRole('radio')) await expect(radio).toBeDisabled();
  },
};

/** Cold butter: the dot still travels, without stretch or overshoot. */
export const ReducedMotion: Story = {
  render: (args) => (
    <ButteryProvider reducedMotion="always">
      <RadioGroup {...args}>
        {plans.map((p) => (
          <RadioGroupItem key={p.value} value={p.value} description={p.description}>
            {p.label}
          </RadioGroupItem>
        ))}
      </RadioGroup>
    </ButteryProvider>
  ),
};
