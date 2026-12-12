import { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { Toaster } from './Toast';
import { useToast } from './useToast';
import { ButteryProvider } from '../../motion';

const messages = [
  { title: 'Draft saved', description: 'Your changes are stored on this device.' },
  { title: 'Invite sent', description: 'maya@studio.dev will get an email shortly.' },
  { title: 'Upload complete', description: 'hero-final-v3.png · 2.4 MB' },
  { title: 'Copied to clipboard' },
  { title: 'Settings updated', description: 'Motion preferences apply to every device you sign in on.' },
];

function Demo({ onUndo }: { onUndo?: () => void }) {
  const { toast, dismiss } = useToast();
  const n = useRef(0);
  const button = 'cursor-pointer rounded-full px-4 py-2 text-sm font-medium';
  return (
    <div className="flex flex-wrap gap-2">
      <button
        className={`${button} bg-neutral-900 text-white`}
        onClick={() => toast(messages[n.current++ % messages.length])}
      >
        Show toast
      </button>
      <button
        className={`${button} bg-neutral-100 text-neutral-800`}
        onClick={() => {
          for (let i = 0; i < 6; i++) toast(messages[n.current++ % messages.length]);
        }}
      >
        Show 6
      </button>
      <button
        className={`${button} bg-neutral-100 text-neutral-800`}
        onClick={() =>
          toast({
            title: 'Moved to Trash',
            description: '3 files',
            action: { label: 'Undo', onClick: onUndo ?? (() => {}), altText: 'Open Trash to restore the files' },
          })
        }
      >
        Delete files
      </button>
      <button className={`${button} bg-neutral-100 text-neutral-800`} onClick={() => dismiss()}>
        Dismiss all
      </button>
    </div>
  );
}

const meta = {
  component: Toaster,
  parameters: { layout: 'centered' },
  args: { duration: 5000 },
  render: (args) => (
    <Toaster {...args}>
      <Demo />
    </Toaster>
  ),
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Toasts render in a portal: query the document, but only Radix's toast items. */
const all = () => [...document.querySelectorAll<HTMLElement>('li[data-state]')];
const cards = () => all().filter((el) => el.dataset.state === 'open');

/** Click "Show toast" a few times. Newest in front, older ones tucked behind. Hover to fan them out. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show toast' }));
    await expect(await waitFor(() => all()[0])).toHaveTextContent('Draft saved');
  },
};

/** Three toasts stacked. They stay until closed so the stack can be inspected. */
export const Stacked: Story = {
  args: { duration: Infinity },
  play: async ({ canvas, userEvent }) => {
    const show = canvas.getByRole('button', { name: 'Show toast' });
    await userEvent.click(show);
    await userEvent.click(show);
    await userEvent.click(show);
    await waitFor(() => expect(cards()).toHaveLength(3));
    // Collapsed: older cards are scaled down behind the newest.
    await waitFor(() => expect(cards()[0].getBoundingClientRect().width).toBeLessThan(cards()[2].getBoundingClientRect().width));
  },
};

/** Hovering (or focusing) the stack fans the toasts out into a list. */
export const Expanded: Story = {
  args: { duration: Infinity },
  play: async ({ canvas, userEvent }) => {
    const show = canvas.getByRole('button', { name: 'Show toast' });
    await userEvent.click(show);
    await userEvent.click(show);
    await userEvent.click(show);
    await waitFor(() => expect(cards()).toHaveLength(3));
    await userEvent.hover(cards()[2]);
    await waitFor(() => {
      const [a, b, c] = cards().map((el) => el.getBoundingClientRect());
      // Full size, no overlap.
      expect(a.width).toBeCloseTo(c.width, 0);
      expect(a.bottom).toBeLessThanOrEqual(b.top + 1);
      expect(b.bottom).toBeLessThanOrEqual(c.top + 1);
    });
  },
};

/** An action button. Clicking it runs the action and closes the toast. */
export const WithAction: Story = {
  args: { duration: Infinity },
  render: (args) => (
    <Toaster {...args}>
      <Demo onUndo={WithActionUndo} />
    </Toaster>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Delete files' }));
    await waitFor(() => expect(all()).toHaveLength(1));
    const undo = all()[0].querySelector<HTMLButtonElement>('button')!;
    await expect(undo).toHaveTextContent('Undo');
    await userEvent.click(undo);
    await expect(WithActionUndo).toHaveBeenCalledOnce();
    await waitFor(() => expect(all()).toHaveLength(0), { timeout: 3000 });
  },
};
const WithActionUndo = fn();

/** The close button fades the toast out; the rest of the stack closes the gap. */
export const Close: Story = {
  args: { duration: Infinity },
  play: async ({ canvas, userEvent }) => {
    const show = canvas.getByRole('button', { name: 'Show toast' });
    await userEvent.click(show);
    await userEvent.click(show);
    await waitFor(() => expect(cards()).toHaveLength(2));
    await userEvent.hover(cards()[1]);
    await userEvent.click(cards()[1].querySelector<HTMLButtonElement>('[aria-label="Close"]')!);
    await waitFor(() => expect(all()).toHaveLength(1), { timeout: 3000 });
    await expect(all()[0]).toHaveTextContent('Draft saved');
  },
};

/** Toasts leave on their own after `duration` (1.5s here), unless the stack is hovered or focused. */
export const AutoDismiss: Story = {
  args: { duration: 1500 },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show toast' }));
    await waitFor(() => expect(cards()).toHaveLength(1));
    await waitFor(() => expect(all()).toHaveLength(0), { timeout: 4000 });
  },
};

/** More toasts than `visibleToasts`: a "+N more" pill sits above the collapsed stack. */
export const MoreIndicator: Story = {
  args: { duration: Infinity },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show 6' }));
    await waitFor(() => expect(cards()).toHaveLength(6));
    const pill = canvas.getByText('+3 more');
    await waitFor(() => expect(Number(pill.parentElement!.style.opacity)).toBeGreaterThan(0.99));
  },
};

/**
 * Fanned out, the list scrolls once it's taller than `expandedHeight`: wheel,
 * or drag it vertically and flick to coast. Toasts fade at the window's edges.
 */
export const Scrollable: Story = {
  args: { duration: Infinity, expandedHeight: 260 },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show 6' }));
    await waitFor(() => expect(cards()).toHaveLength(6));
    await userEvent.hover(cards()[5]);
    const oldest = cards()[0];
    await waitFor(() => expect(Number(oldest.style.opacity)).toBeLessThan(0.01)); // beyond the window
    const viewport = oldest.parentElement!;
    for (let i = 0; i < 6; i++) viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
    await waitFor(() => expect(Number(oldest.style.opacity)).toBeGreaterThan(0.99)); // scrolled into view
  },
};

/** Fanned out, the header shows the count and a "Clear all" button. */
export const ClearAll: Story = {
  args: { duration: Infinity },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show 6' }));
    await waitFor(() => expect(cards()).toHaveLength(6));
    await userEvent.hover(cards()[5]);
    await expect(canvas.getByText('6 notifications')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear all' }));
    await waitFor(() => expect(all()).toHaveLength(0), { timeout: 3000 });
  },
};

/** Anchored to the top: the stack grows downward and toasts drop in from above. */
export const TopCenter: Story = {
  args: { position: 'top-center', duration: Infinity },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show toast' }));
    const card = await waitFor(() => cards()[0]);
    await waitFor(() => expect(card.getBoundingClientRect().top).toBeLessThan(window.innerHeight / 2));
  },
};

/** Cold butter: no overshoot, everything still moves to the same places. */
export const ReducedMotion: Story = {
  args: { duration: Infinity },
  render: (args) => (
    <ButteryProvider reducedMotion="always">
      <Toaster {...args}>
        <Demo />
      </Toaster>
    </ButteryProvider>
  ),
};
