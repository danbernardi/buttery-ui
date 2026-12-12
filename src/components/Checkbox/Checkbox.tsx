import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as RadixCheckbox from '@radix-ui/react-checkbox';
import { cn } from '../../utils';
import { springValue, springs, useReducedMotion, useResolvedSpring, type SpringConfig } from '../../motion';

/**
 * Checkbox on Radix (button semantics, Space to toggle, form value, indeterminate).
 *
 * Motion, transform and opacity only:
 * - The fill springs in from the center.
 * - The check mark draws left to right: a sliding mask reveals it, so no
 *   stroke animation.
 * - The box squishes while pressed and wobbles when it toggles.
 * - Indeterminate shows a dash that grows from the center.
 */

export type CheckedState = boolean | 'indeterminate';

export interface CheckboxProps {
  checked?: CheckedState;
  defaultChecked?: CheckedState;
  onCheckedChange?: (checked: CheckedState) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  value?: string;
  /** Label, rendered next to the box. Clicking it toggles too. */
  children?: ReactNode;
  /** Secondary text under the label. */
  description?: ReactNode;
  /** Spring for the fill and check. Default roomTemp. */
  spring?: SpringConfig;
  className?: string;
}

const DRAW_SPRING: SpringConfig = { stiffness: 260, damping: 24 }; // a beat slower than the fill, so the check draws after it
const PRESS_SCALE = 0.86;
const TOGGLE_KICK = -5; // velocity (scale/s) that dents the box when it toggles

export function Checkbox({
  checked: checkedProp,
  defaultChecked = false,
  onCheckedChange,
  disabled,
  required,
  name,
  value,
  children,
  description,
  spring = springs.roomTemp,
  className,
}: CheckboxProps) {
  const [inner, setInner] = useState<CheckedState>(defaultChecked);
  const checked = checkedProp ?? inner;
  const reduced = useReducedMotion();
  const fillSpring = useResolvedSpring(spring);
  const drawSpring = useResolvedSpring(DRAW_SPRING);
  const wobble = useResolvedSpring(springs.softened);
  const on = checked === true ? 1 : 0;
  const mixed = checked === 'indeterminate' ? 1 : 0;

  const [sp] = useState(() => ({
    fill: springValue(on || mixed, fillSpring, { restDelta: 0.002, restSpeed: 0.01 }),
    draw: springValue(on, drawSpring, { restDelta: 0.002, restSpeed: 0.01 }),
    dash: springValue(mixed, fillSpring, { restDelta: 0.002, restSpeed: 0.01 }),
    box: springValue(1, wobble, { restDelta: 0.001, restSpeed: 0.01 }),
  }));
  const [box, setBox] = useState<HTMLButtonElement | null>(null);
  const [fill, setFill] = useState<HTMLSpanElement | null>(null);
  const [mask, setMask] = useState<HTMLSpanElement | null>(null);
  const [mark, setMark] = useState<HTMLSpanElement | null>(null);
  const [dash, setDash] = useState<HTMLSpanElement | null>(null);
  const first = useRef(true);
  const descriptionId = useId();
  const labelId = useId();

  useLayoutEffect(() => {
    sp.fill.setConfig(fillSpring);
    sp.dash.setConfig(fillSpring);
    sp.box.setConfig(wobble);
  }, [sp, fillSpring, wobble]);

  // State → springs.
  useLayoutEffect(() => {
    sp.fill.set(on || mixed);
    sp.dash.set(mixed);
    // Draw at the slower pace, erase at the fill's faster one.
    sp.draw.setConfig(on ? drawSpring : fillSpring);
    sp.draw.set(on);
    if (first.current) {
      first.current = false;
      return;
    }
    if (!reduced) sp.box.set(1, { velocity: TOGGLE_KICK });
  }, [sp, on, mixed, reduced, drawSpring, fillSpring]);

  // Springs → DOM.
  useLayoutEffect(() => {
    if (!box || !fill || !mask || !mark || !dash) return;
    const write = () => {
      const f = sp.fill.get();
      const d = clamp01(sp.draw.get());
      box.style.setProperty('transform', `scale(${sp.box.get()})`);
      fill.style.setProperty('opacity', String(clamp01(f)));
      fill.style.setProperty('transform', `scale(${0.4 + 0.6 * f})`);
      // Reveal: the mask slides in from the left while the mark counter-slides, so the mark stays put.
      mask.style.setProperty('transform', `translateX(${(d - 1) * 100}%)`);
      mark.style.setProperty('transform', `translateX(${(1 - d) * 100}%)`);
      dash.style.setProperty('transform', `scaleX(${Math.max(0, sp.dash.get())})`);
    };
    const unsubs = [sp.fill, sp.draw, sp.dash, sp.box].map((s) => s.subscribe(write));
    write();
    return () => unsubs.forEach((u) => u());
  }, [box, fill, mask, mark, dash, sp]);

  const press = (down: boolean) => {
    if (disabled || reduced) return;
    sp.box.set(down ? PRESS_SCALE : 1);
  };

  return (
    <label
      className={cn(
        'inline-flex items-start gap-3 select-none',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
        className,
      )}
      onPointerDown={() => press(true)}
      onPointerUp={() => press(false)}
      onPointerLeave={() => press(false)}
      onPointerCancel={() => press(false)}
    >
      <RadixCheckbox.Root
        ref={setBox}
        checked={checked}
        onCheckedChange={(next) => {
          if (checkedProp === undefined) setInner(next);
          onCheckedChange?.(next);
        }}
        disabled={disabled}
        required={required}
        name={name}
        value={value}
        // Name from the label text only; the description is attached separately.
        aria-labelledby={children ? labelId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        className={cn(
          'relative mt-px grid size-5 shrink-0 place-items-center rounded-md border-[1.5px] border-neutral-300 bg-white outline-none will-change-transform',
          'focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed',
        )}
      >
        <span ref={setFill} aria-hidden className="absolute -inset-[1.5px] rounded-md bg-neutral-900 opacity-0" />
        <span aria-hidden className="relative block size-3.5 overflow-hidden">
          {/* The mask must clip: it slides away while the mark counter-slides, so only the overlap shows. */}
          <span ref={setMask} className="absolute inset-0 block overflow-hidden">
            <span ref={setMark} className="absolute inset-0 block">
              <svg viewBox="0 0 14 14" className="size-3.5">
                <path d="M2.5 7.5l3 3 6-7" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </span>
          <span ref={setDash} className="absolute top-1/2 left-0.5 right-0.5 -mt-px h-0.5 rounded-full bg-white" style={{ transform: 'scaleX(0)' }} />
        </span>
      </RadixCheckbox.Root>
      {(children || description) && (
        <span className="flex flex-col gap-0.5">
          {children && (
            <span id={labelId} className="text-sm font-medium text-neutral-900">
              {children}
            </span>
          )}
          {description && (
            <span id={descriptionId} className="text-sm text-neutral-500">
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
