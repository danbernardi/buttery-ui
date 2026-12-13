import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { DragDrop, Draggable, Dropzone, type DismissDirection, type DropzoneItems } from './DragDrop';
import { useDraggable } from './useDraggable';
import { ButteryProvider } from '../../motion';

const titles: Record<string, string> = {
  t1: 'Tune softened spring',
  t2: 'Record interrupt-test GIF',
  t3: 'Write cold butter docs',
  t4: 'Slider lagging label',
  t5: 'Toast swipe velocity',
  t6: 'Publish to npm',
  t7: 'Name check on npm',
};

const ideas = ['Spring playground', 'Benchmark page', 'Butter demo skin', 'Tooltip stretch', 'Progress bar', 'Skeleton proofing pulse'];

/** Seed tasks by id; added cards ("n0", "n1"…) cycle through the ideas. */
const titleOf = (id: string) => titles[id] ?? ideas[Number(id.slice(1)) % ideas.length];

function Card({ id, exit }: { id: string; exit: DismissDirection }) {
  const { dismiss } = useDraggable();
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium text-neutral-800">{titleOf(id)}</span>
      <button
        type="button"
        aria-label={`Remove ${titleOf(id)}`}
        onClick={() => dismiss(exit)}
        className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:outline-none"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

interface BoardProps {
  initial: DropzoneItems;
  zones: { id: string; label: string }[];
  exit?: DismissDirection;
  onItemsChange?: (items: DropzoneItems) => void;
  onDismiss?: (id: string) => void;
}

function Board({ initial, zones, exit = 'scale', onItemsChange, onDismiss }: BoardProps) {
  const [items, setItems] = useState(initial);
  const [nextIdea, setNextIdea] = useState(0);
  const change = (next: DropzoneItems) => {
    setItems(next);
    onItemsChange?.(next);
  };
  const add = (zone: string) => {
    const id = `n${nextIdea}`;
    setNextIdea(nextIdea + 1);
    change({ ...items, [zone]: [id, ...items[zone]] });
  };
  return (
    <DragDrop items={items} onItemsChange={change} onDismiss={onDismiss}>
      <div className="flex items-start gap-4">
        {zones.map((zone) => (
          <section key={zone.id} className="w-64">
            <header className="mb-2 flex items-center justify-between px-1">
              <h3 className="text-sm font-semibold text-neutral-900">
                {zone.label} <span className="font-normal text-neutral-500">{items[zone.id].length}</span>
              </h3>
              <button
                type="button"
                onClick={() => add(zone.id)}
                className="cursor-pointer rounded-full px-2 py-0.5 text-sm text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              >
                + Add
              </button>
            </header>
            <Dropzone id={zone.id} label={zone.label}>
              {items[zone.id].map((id) => (
                <Draggable key={id} id={id} label={titleOf(id)}>
                  <Card id={id} exit={exit} />
                </Draggable>
              ))}
            </Dropzone>
          </section>
        ))}
      </div>
    </DragDrop>
  );
}

const kanban = {
  initial: { todo: ['t1', 't2', 't3'], doing: ['t4', 't5'], done: ['t6'] },
  zones: [
    { id: 'todo', label: 'To do' },
    { id: 'doing', label: 'Doing' },
    { id: 'done', label: 'Done' },
  ],
};

const meta = {
  component: DragDrop,
  // Top-aligned: a centered board would re-center (and jump) as columns change height.
  parameters: { layout: 'padded' },
  args: { items: {}, onItemsChange: fn(), onDismiss: fn(), children: null },
  render: (args) => <Board {...kanban} onItemsChange={args.onItemsChange} onDismiss={args.onDismiss} />,
} satisfies Meta<typeof DragDrop>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Drag cards within and between lists; the others spring out of the way.
 * Throw a card and its release velocity carries into the drop. + Add springs a
 * card in; × dismisses it and the rest close the gap.
 */
export const Kanban: Story = {};

/** Keyboard: Space picks up, arrows move (left/right changes list), Space drops, Escape cancels. */
export const Keyboard: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const first = canvas.getAllByRole('listitem')[0];
    first.focus();
    await userEvent.keyboard(' ');
    await expect(first).toHaveAttribute('data-dragging');
    await userEvent.keyboard('{ArrowDown}');
    await expect(args.onItemsChange).toHaveBeenLastCalledWith({ todo: ['t2', 't1', 't3'], doing: ['t4', 't5'], done: ['t6'] });
    await userEvent.keyboard('{ArrowRight}');
    await expect(args.onItemsChange).toHaveBeenLastCalledWith({ todo: ['t2', 't3'], doing: ['t4', 't1', 't5'], done: ['t6'] });
    // Focus follows the card into the other list.
    await waitFor(() => expect(canvas.getByRole('list', { name: 'Doing' })).toContainElement(document.activeElement as HTMLElement));
    await userEvent.keyboard(' ');
    await expect(document.activeElement).not.toHaveAttribute('data-dragging');
  },
};

/** Escape returns the card to where it was picked up. */
export const KeyboardCancel: Story = {
  play: async ({ canvas, userEvent, args }) => {
    canvas.getAllByRole('listitem')[0].focus();
    await userEvent.keyboard(' {ArrowDown}{ArrowDown}{Escape}');
    await expect(args.onItemsChange).toHaveBeenLastCalledWith(kanban.initial);
  },
};

/** × scales the card away (the default), then removes it; the others close the gap. */
export const Dismiss: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Record interrupt-test GIF' }));
    await waitFor(() => expect(args.onDismiss).toHaveBeenCalledWith('t2'));
    await waitFor(() => expect(canvas.queryByText('Record interrupt-test GIF')).not.toBeInTheDocument());
  },
};

/** dismiss('right'): the card slides off on a softer spring, fading as it goes. */
export const DismissSlide: Story = {
  render: (args) => <Board {...kanban} exit="right" onItemsChange={args.onItemsChange} onDismiss={args.onDismiss} />,
};

/** + Add springs a new card in at the top. */
export const Add: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole('button', { name: '+ Add' })[0]);
    await expect(canvas.getByText('Spring playground')).toBeInTheDocument();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(7);
  },
};

/** One list: a sortable list. */
export const SingleList: Story = {
  render: (args) => (
    <Board
      initial={{ list: ['t1', 't2', 't3', 't4', 't5'] }}
      zones={[{ id: 'list', label: 'Backlog' }]}
      onItemsChange={args.onItemsChange}
      onDismiss={args.onDismiss}
    />
  ),
};

/** Cold butter mode: fridge springs, no lift or tilt. Everything still moves to where it belongs. */
export const ReducedMotion: Story = {
  decorators: [(Story) => <ButteryProvider reducedMotion="always"><Story /></ButteryProvider>],
};
