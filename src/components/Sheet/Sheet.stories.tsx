import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from './Sheet';
import { ButteryProvider, springs, type SpringConfig } from '../../motion';

const places = [
  ['Blue Bottle', 'Coffee · 0.2 mi'],
  ['Tartine Manufactory', 'Bakery · 0.4 mi'],
  ['Dolores Park', 'Park · 0.5 mi'],
  ['Bi-Rite Creamery', 'Ice cream · 0.5 mi'],
  ['Mission Dolores', 'Landmark · 0.6 mi'],
  ['Foreign Cinema', 'Restaurant · 0.7 mi'],
  ['Ritual Coffee', 'Coffee · 0.8 mi'],
  ['Valencia Street Books', 'Bookstore · 0.8 mi'],
  ['Clarion Alley', 'Murals · 0.9 mi'],
  ['Zuni Café', 'Restaurant · 1.1 mi'],
  ['Hayes Valley Playground', 'Park · 1.2 mi'],
  ['SFJAZZ Center', 'Music venue · 1.3 mi'],
  ['Alamo Square', 'Park · 1.6 mi'],
  ['The Mill', 'Bakery · 1.8 mi'],
];

function Demo(args: Parameters<typeof Sheet>[0] & { contentSpring?: SpringConfig; width?: 'full' | 'contained' }) {
  const { contentSpring, width, ...sheetArgs } = args;
  return (
    <Sheet {...sheetArgs}>
      <SheetTrigger className="cursor-pointer rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">
        Nearby places
      </SheetTrigger>
      <SheetContent spring={contentSpring} width={width}>
        <SheetHeader className="flex items-start justify-between">
          <div>
            <SheetTitle>Nearby</SheetTitle>
            <SheetDescription>{places.length} places within walking distance</SheetDescription>
          </div>
          <SheetClose className="cursor-pointer rounded-full bg-neutral-100 px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-200">
            Done
          </SheetClose>
        </SheetHeader>
        <SheetBody>
          <ul className="divide-y divide-neutral-100">
            {places.map(([name, kind]) => (
              <li key={name} className="py-3">
                <p className="font-medium text-neutral-900">{name}</p>
                <p className="text-sm text-neutral-500">{kind}</p>
              </li>
            ))}
          </ul>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

const meta = {
  component: Sheet,
  parameters: { layout: 'centered' },
  args: { onOpenChange: fn(), onSnapChange: fn(), children: null },
  render: (args) => <Demo {...args} />,
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Drag the grip: fling down to close, flick up to expand, or drag slowly and it
 * settles on the nearest snap point. The list scrolls on its own and never moves the sheet.
 */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Nearby places' }));
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role=dialog]')!);
    await expect(dialog).toHaveAccessibleName('Nearby');
    // Full width by default.
    await expect(dialog.getBoundingClientRect().width).toBe(document.documentElement.clientWidth);
    await expect(args.onOpenChange).toHaveBeenCalledWith(true);
  },
};

/** Keyboard: the grip is a button. Enter cycles snap points, arrows step, Escape closes. */
export const Keyboard: Story = {
  args: { defaultOpen: true },
  play: async ({ userEvent, args }) => {
    const grip = await waitFor(() => document.querySelector<HTMLElement>('[aria-label^="Resize sheet"]')!);
    grip.focus();
    await userEvent.keyboard('{ArrowUp}');
    await expect(args.onSnapChange).toHaveBeenLastCalledWith(1);
    await userEvent.keyboard('{ArrowDown}');
    await expect(args.onSnapChange).toHaveBeenLastCalledWith(0);
    await userEvent.keyboard('{Escape}');
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull(), { timeout: 3000 });
  },
};

/** Centered with a max width, for wide screens. Full width is the default. */
export const Contained: Story = {
  args: { defaultOpen: true },
  render: (args) => <Demo {...args} width="contained" />,
  play: async () => {
    const dialog = await waitFor(() => document.querySelector<HTMLElement>('[role=dialog]')!);
    await expect(dialog.getBoundingClientRect().width).toBeLessThan(window.innerWidth);
  },
};

/** Three snap points: peek (180px), half, and nearly full. */
export const ThreeSnapPoints: Story = {
  args: { snapPoints: [180, 0.5, 0.92], defaultOpen: true },
};

/** Not dismissible by dragging: the smallest snap point is the floor. Close with the button or Escape. */
export const NotDismissible: Story = {
  args: { dismissible: false, defaultOpen: true },
};

/** A snappier spring for smaller sheets. */
export const RoomTemp: Story = {
  args: { defaultOpen: true },
  render: (args) => <Demo {...args} contentSpring={springs.roomTemp} />,
};

/** Cold butter mode: fridge spring, no grip stretch. */
export const ReducedMotion: Story = {
  args: { defaultOpen: true },
  decorators: [(Story) => <ButteryProvider reducedMotion="always"><Story /></ButteryProvider>],
};
