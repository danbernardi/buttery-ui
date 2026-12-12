import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import {
  Carousel,
  CarouselContent,
  CarouselDots,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselProps,
  type SlideEffect,
} from './Carousel';
import { ButteryProvider, springs } from '../../motion';

const projects = [
  { name: 'Northwind Atlas', kind: 'Mapping platform', year: '2026', bg: 'bg-[#1d3557]', fg: 'text-white' },
  { name: 'Pollen', kind: 'Garden planner app', year: '2025', bg: 'bg-[#e9c46a]', fg: 'text-neutral-900' },
  { name: 'Ledger & Line', kind: 'Bookkeeping dashboard', year: '2025', bg: 'bg-[#2a9d8f]', fg: 'text-white' },
  { name: 'Tidewater', kind: 'Marine weather', year: '2024', bg: 'bg-[#264653]', fg: 'text-white' },
  { name: 'Quill', kind: 'Writing tool', year: '2024', bg: 'bg-[#f4f1ea]', fg: 'text-neutral-900' },
  { name: 'Kiln', kind: 'Ceramics studio site', year: '2023', bg: 'bg-[#bc4b51]', fg: 'text-white' },
];

function Slides({ itemClassName = 'basis-[78%]' }: { itemClassName?: string }) {
  return (
    <CarouselContent>
      {projects.map((p) => (
        <CarouselItem key={p.name} className={itemClassName}>
          <article className={`flex h-72 flex-col justify-between rounded-3xl p-8 ${p.bg} ${p.fg}`}>
            <span className="text-sm opacity-70">{p.year}</span>
            <div>
              <h3 className="text-3xl font-bold tracking-tight">{p.name}</h3>
              <p className="mt-1 opacity-80">{p.kind}</p>
              <a href="#case-study" className="mt-4 inline-block text-sm font-medium underline underline-offset-4">
                View case study
              </a>
            </div>
          </article>
        </CarouselItem>
      ))}
    </CarouselContent>
  );
}

function Demo(props: Omit<CarouselProps, 'children'> & { itemClassName?: string }) {
  const { itemClassName, ...rest } = props;
  return (
    <Carousel {...rest} className="w-[640px]">
      <Slides itemClassName={itemClassName} />
      <div className="mt-5 flex items-center justify-between px-1">
        <CarouselDots />
        <div className="flex gap-2">
          <CarouselPrevious />
          <CarouselNext />
        </div>
      </div>
    </Carousel>
  );
}

const meta = {
  component: Carousel,
  parameters: { layout: 'centered' },
  args: {
    'aria-label': 'Selected projects',
    onIndexChange: fn(),
    children: null,
  },
  render: (args) => <Demo {...args} />,
} satisfies Meta<typeof Carousel>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Drag and flick: release velocity seeds the spring, so a hard flick travels further.
 * Grab it mid-glide to catch it. Pull past either end to feel the rubber band.
 */
export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('group', { name: '1 of 6' })).not.toHaveAttribute('inert');
    await expect(canvas.getByRole('button', { name: 'Previous slide' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Next slide' }));
    await expect(args.onIndexChange).toHaveBeenCalledWith(1);
    await expect(canvas.getByText('Slide 2 of 6')).toBeInTheDocument();
  },
};

/**
 * Arrow keys, Home and End move between slides once focus is inside the carousel:
 * click a slide, or Tab to a control.
 */
export const Keyboard: Story = {
  play: async ({ canvas, userEvent, args }) => {
    // Clicking a slide gives the carousel focus.
    await userEvent.click(canvas.getByRole('heading', { name: 'Northwind Atlas' }));
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    await expect(args.onIndexChange).toHaveBeenLastCalledWith(2);
    await userEvent.keyboard('{End}');
    await expect(args.onIndexChange).toHaveBeenLastCalledWith(5);

    // At the end, Next is aria-disabled but keeps focus, so the keys keep working.
    const next = canvas.getByRole('button', { name: 'Next slide' });
    next.focus();
    await userEvent.click(next);
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(args.onIndexChange).toHaveBeenLastCalledWith(4);
  },
};

/** The dots are buttons too, and the active pill follows the track every frame. */
export const DotNavigation: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Go to slide 4' }));
    await expect(args.onIndexChange).toHaveBeenCalledWith(3);
    await expect(canvas.getByRole('button', { name: 'Go to slide 4' })).toHaveAttribute('aria-current', 'true');
  },
};

/** One slide per view, aligned to the start. */
export const FullWidth: Story = {
  args: { align: 'start' },
  render: (args) => <Demo {...args} itemClassName="basis-full" />,
};

const depth: SlideEffect = (d) => {
  const a = Math.min(1, Math.abs(d));
  return { transform: `scale(${1 - a * 0.12})`, opacity: 1 - a * 0.5 };
};

/** slideEffect: neighbors shrink and fade by their distance from center. Runs every frame, no re-renders. */
export const Depth: Story = {
  args: { slideEffect: depth },
  render: (args) => <Demo {...args} itemClassName="basis-[64%]" />,
};

const lean: SlideEffect = (_, v) => {
  const skew = Math.max(-10, Math.min(10, v * -3));
  return { transform: `skewX(${skew}deg)` };
};

/**
 * Velocity-aware: slides lean into the drag and straighten as the track settles.
 * The lean is secondary motion: its own soft spring chases the track's velocity,
 * so it eases in and out instead of snapping.
 */
export const VelocityLean: Story = {
  args: { slideEffect: lean },
};

/** Same lean with a lazier velocity spring: a heavier, more fluid follow-through. */
export const VelocityLeanLazy: Story = {
  args: { slideEffect: lean, velocitySpring: { stiffness: 60, damping: 14, mass: 1 } },
};

/** Heavier, slower spring for big hero carousels. */
export const Melted: Story = {
  args: { spring: springs.melted, align: 'start' },
  render: (args) => <Demo {...args} itemClassName="basis-full" />,
};

/** Cold butter mode: springs.fridge, so no overshoot. Navigation still works the same. */
export const ReducedMotion: Story = {
  decorators: [(Story) => <ButteryProvider reducedMotion="always"><Story /></ButteryProvider>],
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Next slide' }));
    await expect(args.onIndexChange).toHaveBeenCalledWith(1);
  },
};
