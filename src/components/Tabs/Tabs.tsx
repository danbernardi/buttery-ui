import { useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import * as RadixTabs from '@radix-ui/react-tabs';
import { cn } from '../../utils';
import { springValue, springs, useReducedMotion, useResolvedSpring, type SpringConfig } from '../../motion';

export const Tabs = RadixTabs.Root;

export interface TabsListProps extends ComponentPropsWithoutRef<typeof RadixTabs.List> {
  /** Spring for the leading edge of the indicator. Defaults to `springs.roomTemp`. */
  spring?: SpringConfig;
  /**
   * How much slower the trailing edge is (0–1). Lower = longer caterpillar.
   * 1 makes both edges move together. Default 0.4.
   */
  lag?: number;
  indicatorClassName?: string;
}

const soften = ({ stiffness, damping, mass = 1 }: SpringConfig, f: number): SpringConfig => ({
  // Scale damping by sqrt(f) to keep the damping ratio (and so the "feel") the same.
  stiffness: stiffness * f,
  damping: damping * Math.sqrt(f),
  mass,
});

export function TabsList({
  spring = springs.roomTemp,
  lag = 0.4,
  className,
  indicatorClassName,
  children,
  ...props
}: TabsListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);
  const leading = useResolvedSpring(spring);
  const reduced = useReducedMotion();
  const trailing = reduced ? leading : soften(leading, lag);

  const precision = { restDelta: 0.1, restSpeed: 1 }; // px
  const [left] = useState(() => springValue(0, leading, precision));
  const [right] = useState(() => springValue(0, leading, precision));
  const config = useRef({ leading, trailing });
  useLayoutEffect(() => {
    config.current = { leading, trailing };
  });

  useLayoutEffect(() => {
    const list = listRef.current;
    const indicator = indicatorRef.current;
    if (!list || !indicator) return;

    let l = 0;
    let r = 0;
    let first = true;
    const render = () => {
      indicator.style.transform = `translateX(${l}px)`;
      indicator.style.width = `${Math.max(0, r - l)}px`;
    };
    const unsubL = left.subscribe((v) => ((l = v), render()));
    const unsubR = right.subscribe((v) => ((r = v), render()));

    const update = () => {
      const active = list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
      if (!active) return;
      const nextL = active.offsetLeft;
      const nextR = nextL + active.offsetWidth;
      if (first) {
        left.jump(nextL);
        right.jump(nextR);
        indicator.style.opacity = '1';
        first = false;
        return;
      }
      const { leading, trailing } = config.current;
      const movingRight = nextL > left.getTarget();
      // The edge in the direction of travel leaves first; the other one follows.
      left.setConfig(movingRight ? trailing : leading);
      right.setConfig(movingRight ? leading : trailing);
      left.set(nextL);
      right.set(nextR);
    };

    update();
    const mo = new MutationObserver(update);
    mo.observe(list, { subtree: true, attributeFilter: ['data-state'] });
    const ro = new ResizeObserver(update);
    ro.observe(list);
    return () => {
      unsubL();
      unsubR();
      mo.disconnect();
      ro.disconnect();
    };
  }, [left, right]);

  return (
    <RadixTabs.List
      ref={listRef}
      className={cn('relative inline-flex items-center rounded-full bg-neutral-200 p-1', className)}
      {...props}
    >
      <div
        ref={indicatorRef}
        aria-hidden
        className={cn(
          'absolute inset-y-1 left-0 rounded-full bg-white opacity-0 shadow-sm will-change-transform',
          indicatorClassName,
        )}
      />
      {children}
    </RadixTabs.List>
  );
}

export function TabsTrigger({ className, ...props }: ComponentPropsWithoutRef<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(
        'relative z-10 cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium text-neutral-500',
        'transition-colors duration-150 data-[state=active]:text-neutral-900',
        'outline-none focus-visible:ring-2 focus-visible:ring-neutral-900',
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = RadixTabs.Content;
