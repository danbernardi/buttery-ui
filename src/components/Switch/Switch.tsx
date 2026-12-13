import { useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import * as RadixSwitch from '@radix-ui/react-switch';
import { cn } from '../../utils';
import { springs, useReducedMotion, useSpring, useSpringEffect, type SpringConfig } from '../../motion';

export interface SwitchProps
  extends Omit<ComponentPropsWithoutRef<typeof RadixSwitch.Root>, 'asChild'> {
  /** Spring for the thumb and fill. Defaults to `springs.softened`. */
  spring?: SpringConfig;
  /**
   * How much the thumb stretches per unit of velocity (progress/s).
   * 0 disables squash and stretch. Default 0.035.
   */
  stretch?: number;
  /** Max horizontal stretch factor. Default 1.45. */
  maxStretch?: number;
  /** Classes for the thumb. */
  thumbClassName?: string;
  /**
   * Classes for the "on" fill. It fades in over the track (className is the
   * "off" color) with the same spring as the thumb, so color and motion stay
   * in sync, even through interrupts.
   */
  fillClassName?: string;
}

interface Layout {
  /** Distance the thumb travels from off to on, in px. */
  travel: number;
  /** Thumb width at rest. */
  width: number;
  /** Gap between the thumb and the track edge at rest. */
  inset: number;
  /** Max vertical scale before the thumb pokes out of the track. */
  maxScaleY: number;
}

export function Switch({
  checked: checkedProp,
  defaultChecked = false,
  onCheckedChange,
  spring = springs.softened,
  stretch = 0.035,
  maxStretch = 1.45,
  className,
  thumbClassName,
  fillClassName,
  ...props
}: SwitchProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultChecked);
  const checked = checkedProp ?? uncontrolled;

  const rootRef = useRef<HTMLButtonElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const layout = useRef<Layout>({ travel: 0, width: 0, inset: 0, maxScaleY: 1 });
  const reduced = useReducedMotion();

  // 0 = off, 1 = on. The spring lives outside React: no re-render per frame.
  const progress = useSpring(checked ? 1 : 0, spring);

  const render = (p: number, v: number) => {
    const thumb = thumbRef.current;
    const fill = fillRef.current;
    if (!thumb || !fill) return;
    const { travel, width: w, inset, maxScaleY } = layout.current;

    // Desired squash and stretch: elongate along travel, centered on the thumb.
    const sx = Math.min(maxStretch, 1 + (reduced ? 0 : stretch) * Math.abs(v));
    const x = p * travel;
    // Edges of the stretched thumb, relative to its rest position when off...
    let left = x - ((sx - 1) * w) / 2;
    let right = x + w + ((sx - 1) * w) / 2;
    // ...clamped to the track's walls. Overshoot squashes against a wall
    // instead of sliding through it.
    left = Math.max(-inset, Math.min(left, travel + inset));
    right = Math.min(travel + w + inset, Math.max(right, left + w * 0.5));

    const scaleX = (right - left) / w;
    const scaleY = Math.min(maxScaleY, 1 / scaleX); // preserve volume, within the track
    const tx = (left + right) / 2 - w / 2;
    thumb.style.transform = `translateX(${tx}px) scale(${scaleX}, ${scaleY})`;
    fill.style.opacity = String(Math.min(1, Math.max(0, p)));
  };

  useSpringEffect(progress, render);

  // Measure from the actual rendered sizes, so any skin works.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const thumb = thumbRef.current;
    if (!root || !thumb) return;
    const measure = () => {
      const inset = thumb.offsetLeft;
      layout.current = {
        travel: root.clientWidth - thumb.offsetWidth - 2 * inset,
        width: thumb.offsetWidth,
        inset,
        maxScaleY: root.clientHeight / thumb.offsetHeight,
      };
      render(progress.get(), 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);

  return (
    <RadixSwitch.Root
      ref={rootRef}
      checked={checked}
      onCheckedChange={(next) => {
        setUncontrolled(next);
        onCheckedChange?.(next);
      }}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5',
        'bg-neutral-300',
        'outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span
        ref={fillRef}
        aria-hidden
        className={cn('pointer-events-none absolute inset-0 rounded-[inherit] bg-neutral-900 opacity-0', fillClassName)}
      />
      <RadixSwitch.Thumb
        ref={thumbRef}
        className={cn(
          'pointer-events-none relative block size-6 rounded-full bg-white shadow-sm will-change-transform',
          thumbClassName,
        )}
      />
    </RadixSwitch.Root>
  );
}

export default Switch;
