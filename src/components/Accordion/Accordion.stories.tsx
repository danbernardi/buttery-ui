import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, type AccordionContentProps } from './Accordion';
import { ButteryProvider } from '../../motion';

function Faq(contentProps: AccordionContentProps) {
  return (
    <>
      <AccordionItem value="springs">
        <AccordionTrigger>Why springs instead of easing curves?</AccordionTrigger>
        <AccordionContent {...contentProps}>
          <p>Springs keep their momentum when interrupted.</p>
          <p>Click mid-animation and the motion carries through instead of restarting.</p>
          <p>They're tuned with stiffness, damping and mass rather than a duration.</p>
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="theming">
        <AccordionTrigger>Can I use my own styles?</AccordionTrigger>
        <AccordionContent {...contentProps}>
          <p>Yes. Every part takes a className, and colors come from CSS variables.</p>
          <p>Motion comes from spring tokens, so you can restyle without retuning.</p>
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="reduced">
        <AccordionTrigger>What happens with reduced motion?</AccordionTrigger>
        <AccordionContent {...contentProps}>
          <p>Every spring falls back to springs.fridge: no overshoot, no stretch.</p>
          <p>Panels still open and close, so state changes stay readable.</p>
          <ul className="mt-2 list-disc pl-5">
            <li>Follows prefers-reduced-motion by default</li>
            <li>Can be forced on or off with ButteryProvider</li>
          </ul>
        </AccordionContent>
      </AccordionItem>
    </>
  );
}

const meta = {
  component: Accordion,
  parameters: { layout: 'centered' },
  args: { type: 'single', collapsible: true, onValueChange: fn() },
  render: (args) => (
    <Accordion {...args} className="w-[480px]">
      <Faq />
    </Accordion>
  ),
} satisfies Meta<typeof Accordion>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Panel height has no overshoot; rows stretch apart with its speed, then settle. Click quickly to interrupt. */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button', { name: 'Why springs instead of easing curves?' });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(args.onValueChange).toHaveBeenCalledWith('springs');
    // Content fades in with the panel, so wait for it.
    await waitFor(() => expect(canvas.getByText('Springs keep their momentum when interrupted.')).toBeVisible());
    await userEvent.click(trigger);
    await waitFor(() => expect(canvas.getByText('Springs keep their momentum when interrupted.')).not.toBeVisible());
  },
};

/** Opens with one item already expanded: no animation on mount. */
export const DefaultOpen: Story = {
  args: { defaultValue: 'theming' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Can I use my own styles?' })).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText(/Every part takes a className/)).toBeVisible();
    await expect(canvas.queryByText('Springs keep their momentum when interrupted.')).not.toBeVisible();
  },
};

/** Several items can be open at once. */
export const Multiple: Story = {
  args: { type: 'multiple' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Why springs instead of easing curves?' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Can I use my own styles?' }));
    await expect(canvas.getByRole('button', { name: 'Why springs instead of easing curves?' })).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('button', { name: 'Can I use my own styles?' })).toHaveAttribute('aria-expanded', 'true');
  },
};

/** Extra stretchy rows. */
export const Stretchy: Story = {
  render: (args) => (
    <Accordion {...args} className="w-[480px]">
      <Faq stretch={3} />
    </Accordion>
  ),
};

/** stretch = 0: just the height spring. */
export const NoStretch: Story = {
  render: (args) => (
    <Accordion {...args} className="w-[480px]">
      <Faq stretch={0} />
    </Accordion>
  ),
};

const releases = [
  'v0.4: Carousel with velocity handoff',
  'v0.3: Stretchy tab indicator',
  'v0.2: Squash and stretch switch',
  'v0.1: Interruptible spring solver',
];

/** Content arrives while the panel is opening. The spring retargets mid-flight to the new height. */
function ChangelogAccordion() {
  const [open, setOpen] = useState('');
  const [loaded, setLoaded] = useState(1);
  useEffect(() => {
    if (open !== 'changelog') return;
    // Simulates rows streaming in while the panel opens.
    const timers = [120, 240, 360].map((ms, i) => setTimeout(() => setLoaded(i + 2), ms));
    return () => timers.forEach(clearTimeout);
  }, [open]);
  const onValueChange = (value: string) => {
    if (value === 'changelog') setLoaded(1);
    setOpen(value);
  };
  return (
    <Accordion type="single" collapsible value={open} onValueChange={onValueChange} className="w-[480px]">
      <AccordionItem value="changelog">
        <AccordionTrigger>Changelog</AccordionTrigger>
        <AccordionContent>
          {releases.slice(0, loaded).map((r) => (
            <p key={r} className="py-1">{r}</p>
          ))}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

export const ContentResizesWhileOpening: Story = {
  render: () => <ChangelogAccordion />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Changelog' }));
    await waitFor(() => expect(canvas.getByText('v0.1: Interruptible spring solver')).toBeVisible());
  },
};

/** Cold butter mode: fridge springs everywhere, no row stretch. */
export const ReducedMotion: Story = {
  decorators: [(Story) => <ButteryProvider reducedMotion="always"><Story /></ButteryProvider>],
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole('button', { name: 'Can I use my own styles?' });
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  },
};
