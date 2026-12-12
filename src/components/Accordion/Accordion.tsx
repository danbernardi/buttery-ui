import { useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import * as RadixAccordion from '@radix-ui/react-accordion';
import { cn } from '../../utils';
import { springValue, springs, useReducedMotion, useResolvedSpring, type SpringConfig } from '../../motion';

/**
 * Accordion built on Radix (state, keyboard, ARIA). Motion:
 * - Panel height follows a no-overshoot spring, so the page below never wobbles.
 * - Rows inside stretch apart with the panel's speed and pull back together as
 *   it settles (transform only), so the personality lives in the content.
 * - The chevron rotates on its own springy spring.
 * Height is the one non-transform property we animate; it's a deliberate exception.
 */

export const Accordion = RadixAccordion.Root;

export function AccordionItem({ className, ...props }: ComponentPropsWithoutRef<typeof RadixAccordion.Item>) {
  return <RadixAccordion.Item className={cn('border-b border-neutral-200', className)} {...props} />;
}

/* ------------------------------------------------------------------------------------------------
 * Trigger
 * ----------------------------------------------------------------------------------------------*/

export interface AccordionTriggerProps extends ComponentPropsWithoutRef<typeof RadixAccordion.Trigger> {
  /** Spring for the chevron. Defaults to `springs.softened`. */
  spring?: SpringConfig;
}

export function AccordionTrigger({ className, children, spring = springs.softened, ...props }: AccordionTriggerProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const chevronRef = useRef<SVGSVGElement>(null);
  const resolved = useResolvedSpring(spring);
  const [rotation] = useState(() => springValue(0, resolved));
  const { stiffness, damping, mass } = resolved;
  useLayoutEffect(() => rotation.setConfig({ stiffness, damping, mass }), [rotation, stiffness, damping, mass]);

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const chevron = chevronRef.current;
    if (!button || !chevron) return;
    const angle = () => (button.dataset.state === 'open' ? 180 : 0);
    const unsubscribe = rotation.subscribe((r) => {
      chevron.style.transform = `rotate(${r}deg)`;
    });
    rotation.jump(angle());
    // Radix owns the open state; follow its data-state so we work with any Root config.
    const observer = new MutationObserver(() => rotation.set(angle()));
    observer.observe(button, { attributes: true, attributeFilter: ['data-state'] });
    return () => {
      unsubscribe();
      observer.disconnect();
    };
  }, [rotation]);

  return (
    <RadixAccordion.Header className="flex">
      <RadixAccordion.Trigger
        ref={buttonRef}
        className={cn(
          'flex flex-1 cursor-pointer items-center justify-between gap-4 py-4 text-left font-medium',
          'outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2',
          className,
        )}
        {...props}
      >
        {children}
        <svg ref={chevronRef} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden className="shrink-0 text-neutral-500">
          <path d="M3.5 6l4.5 4.5L12.5 6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </RadixAccordion.Trigger>
    </RadixAccordion.Header>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Content
 * ----------------------------------------------------------------------------------------------*/

/** Critically damped: fast, no overshoot. Height overshoot would shake the page below. */
const panelSpring: SpringConfig = { stiffness: 320, damping: 36, mass: 1 };
/** Cap on the extra gap between rows, in px. */
const MAX_GAP = 20;

export interface AccordionContentProps extends Omit<ComponentPropsWithoutRef<typeof RadixAccordion.Content>, 'forceMount'> {
  /** Spring for the panel height. Default is critically damped (no overshoot). */
  spring?: SpringConfig;
  /**
   * How far rows stretch apart while the panel moves: px of gap per row, per
   * panel-height-per-second of speed. 0 disables. Default 1.2.
   */
  stretch?: number;
  /** When content changes size while open: spring to the new height, or snap. Default 'animate'. */
  resize?: 'animate' | 'instant';
}

export function AccordionContent({
  className,
  children,
  spring = panelSpring,
  stretch = 1.2,
  resize = 'animate',
  ...props
}: AccordionContentProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const resolved = useResolvedSpring(spring);
  const reduced = useReducedMotion();
  const [height] = useState(() => springValue(0, resolved, { restDelta: 0.5, restSpeed: 5 }));
  const { stiffness, damping, mass } = resolved;
  useLayoutEffect(() => height.setConfig({ stiffness, damping, mass }), [height, stiffness, damping, mass]);

  const options = useRef({ stretch, resize });
  useLayoutEffect(() => {
    options.current = { stretch: reduced ? 0 : stretch, resize };
  });

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    let open = outer.dataset.state === 'open';
    // The inner wrapper keeps its natural height whatever the outer's height is,
    // so we can always measure it (even while closed: visibility, not display).
    let full = inner.offsetHeight;

    const unsubscribe = height.subscribe((h, v) => {
      outer.style.height = `${h}px`;
      inner.style.opacity = String(full ? Math.min(1, Math.max(0, h / full)) : 1);

      // Bellows: rows spread apart in proportion to the panel's speed.
      const speed = full ? Math.abs(v) / full : 0; // panel heights per second
      const gap = Math.min(MAX_GAP, speed * options.current.stretch);
      const rows = inner.children as HTMLCollectionOf<HTMLElement>;
      for (let i = 1; i < rows.length; i++) rows[i].style.transform = gap > 0.05 ? `translateY(${i * gap}px)` : '';

      // Fully closed: remove from the accessibility tree and tab order.
      outer.style.visibility = !open && h === 0 && v === 0 ? 'hidden' : '';
    });
    height.jump(open ? full : 0);

    const stateObserver = new MutationObserver(() => {
      const next = outer.dataset.state === 'open';
      if (next === open) return;
      open = next;
      if (open) outer.style.visibility = '';
      height.set(open ? full : 0); // retargets mid-flight with momentum
    });
    stateObserver.observe(outer, { attributes: true, attributeFilter: ['data-state'] });

    // Content changed size (async content, resizing window): follow it.
    const sizeObserver = new ResizeObserver(() => {
      const next = inner.offsetHeight;
      if (next === full) return;
      full = next;
      if (!open) return;
      if (options.current.resize === 'instant' && Math.abs(height.get() - height.getTarget()) < 1) height.jump(full);
      else height.set(full);
    });
    sizeObserver.observe(inner);

    return () => {
      unsubscribe();
      stateObserver.disconnect();
      sizeObserver.disconnect();
    };
  }, [height]);

  return (
    <RadixAccordion.Content ref={outerRef} forceMount className="overflow-hidden" {...props}>
      <div ref={innerRef} className={cn('pb-4 text-neutral-600', className)}>
        {children}
      </div>
    </RadixAccordion.Content>
  );
}
