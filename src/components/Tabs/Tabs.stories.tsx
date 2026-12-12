import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';
import { ButteryProvider } from '../../motion';

const meta = {
  component: TabsList,
  parameters: { layout: 'centered' },
  args: { 'aria-label': 'Project sections' },
  render: (args) => (
    <Tabs defaultValue="overview" onValueChange={fn()} className="w-[420px]">
      <TabsList {...args}>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
        <TabsTrigger value="settings">Settings</TabsTrigger>
        <TabsTrigger value="billing">Billing &amp; usage</TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="p-4 text-sm text-neutral-600">Three deploys this week, all green.</TabsContent>
      <TabsContent value="activity" className="p-4 text-sm text-neutral-600">Maya merged “Retarget springs mid-flight”.</TabsContent>
      <TabsContent value="settings" className="p-4 text-sm text-neutral-600">Default spring: roomTemp.</TabsContent>
      <TabsContent value="billing" className="p-4 text-sm text-neutral-600">Free plan, 2 of 3 seats used.</TabsContent>
    </Tabs>
  ),
} satisfies Meta<typeof TabsList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Stretchy indicator: the leading edge leaves first, the trailing edge follows a beat later. Jump from Overview to Billing. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const settings = canvas.getByRole('tab', { name: 'Settings' });
    await userEvent.click(settings);
    await expect(settings).toHaveAttribute('aria-selected', 'true');
    await expect(canvas.getByText('Default spring: roomTemp.')).toBeVisible();
  },
};

/** A long caterpillar: the trailing edge is much softer. */
export const ExtraStretchy: Story = {
  args: { lag: 0.18 },
};

/** lag = 1: both edges share one spring, like a typical sliding indicator. */
export const NoStretch: Story = {
  args: { lag: 1 },
};

/** Cold butter mode: both edges use springs.fridge, so there's no stretch and no overshoot. */
export const ReducedMotion: Story = {
  decorators: [(Story) => <ButteryProvider reducedMotion="always"><Story /></ButteryProvider>],
  play: async ({ canvas, userEvent }) => {
    const activity = canvas.getByRole('tab', { name: 'Activity' });
    await userEvent.click(activity);
    await expect(activity).toHaveAttribute('aria-selected', 'true');
  },
};
