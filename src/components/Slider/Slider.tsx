import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as RadixSlider from '@radix-ui/react-slider';
import { cn } from '../../utils';
import { springValue, springs, useReducedMotion, useResolvedSpring, type SpringConfig } from '../../motion';

/**
 * Slider on Radix (keyboard, ARIA, ranges, form value).
 *
 * Radix's own thumbs stay in place, invisible, for focus and semantics; what
 * you see is drawn with transforms driven by springs:
 * - The thumb chases the value: tight while dragging, gliding on track clicks,
 *   keyboard steps and snaps between steps.
 * - It stretches with speed and swells while held.
 * - Drag past either end and it rubber-bands, then wobbles back on release.
 * - A value bubble pops up above the thumb while it's held or keyboard-focused.
 */

export interface SliderProps {
  value?: number[];
  defaultValue?: number[];
  onValueChange?: (value: number[]) => void;
  /** Called when a drag or key press ends, with the final value. */
  onValueCommit?: (value: number[]) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Least distance between thumbs of a range, in steps. */
  minStepsBetweenThumbs?: number;
  disabled?: boolean;
  name?: string;
  /** Accessible name. A range gets "<label> minimum" / "<label> maximum". */
  label?: string;
  /** Format the value shown in the bubble. */
  formatValue?: (value: number) => ReactNode;
  /** When to show the value bubble. Default 'active' (held or keyboard-focused). */
  showValue?: 'active' | 'always' | 'never';
  /** Spring for jumps: track clicks, keys, snapping to steps. Default roomTemp. */
  spring?: SpringConfig;
  className?: string;
}

const THUMB = 20; // px, visual and Radix thumb size
const DRAG_SPRING: SpringConfig = { stiffness: 900, damping: 60 }; // follows the finger, just takes the edge off
const JUMP = 0.12; // a value change bigger than this fraction is a jump, even while held
const PULL_RANGE = 28; // px the thumb can be pulled past an end, at most
const STRETCH_PER_SPEED = 0.0005; // thumb scaleX per px/s
const MAX_STRETCH = 1.45;
const PRESS_SCALE = 1.18;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Past an end, movement is resisted more the further it goes, approaching `range`. */
const rubberBand = (overshoot: number, range: number) =>
  Math.sign(overshoot) * (1 - 1 / ((Math.abs(overshoot) * 0.55) / range + 1)) * range;

export function Slider({
  value: valueProp,
  defaultValue = [0],
  onValueChange,
  onValueCommit,
  min = 0,
  max = 100,
  step = 1,
  minStepsBetweenThumbs,
  disabled,
  name,
  label,
  formatValue = (v) => v,
  showValue = 'active',
  spring = springs.roomTemp,
  className,
}: SliderProps) {
  const [inner, setInner] = useState(defaultValue);
  const values = valueProp ?? inner;
  const reduced = useReducedMotion();
  const jump = useResolvedSpring(spring);
  const drag = useResolvedSpring(DRAG_SPRING);
  const wobble = useResolvedSpring(springs.softened);
  const pop = useResolvedSpring(springs.softened);
  const ratio = (v: number) => (max > min ? (v - min) / (max - min) : 0);

  const [sp] = useState(() => ({
    pos: values.map((v) => springValue(ratio(v), jump, { restDelta: 0.0005, restSpeed: 0.005 })),
    pull: springValue(0, wobble, { restDelta: 0.1, restSpeed: 1 }),
    press: springValue(1, pop, { restDelta: 0.001, restSpeed: 0.01 }),
    bubble: values.map(() => springValue(showValue === 'always' ? 1 : 0, pop, { restDelta: 0.002, restSpeed: 0.01 })),
  }));
  const [root, setRoot] = useState<HTMLSpanElement | null>(null);
  const [fill, setFill] = useState<HTMLSpanElement | null>(null);
  const thumbs = useRef<(HTMLSpanElement | null)[]>([]);
  const bubbles = useRef<(HTMLSpanElement | null)[]>([]);
  const held = useRef(false);
  const pullIndex = useRef(-1);
  const prev = useRef(values);
  // The thumb with focus (Radix focuses the nearest thumb on a track press too),
  // and whether that focus came from the keyboard.
  const [activeThumb, setActiveThumb] = useState(-1);
  const [focusVisible, setFocusVisible] = useState(false);
  const [pressed, setPressed] = useState(false);

  // Value → springs. Tight while held, gliding for jumps.
  useLayoutEffect(() => {
    values.forEach((v, i) => {
      const s = sp.pos[i];
      if (!s) return;
      const target = ratio(v);
      const moved = Math.abs(target - ratio(prev.current[i] ?? v));
      s.setConfig(held.current && moved < JUMP ? drag : jump);
      if (target !== s.getTarget()) s.set(target);
    });
    prev.current = values;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values.join(','), min, max, sp, drag, jump]);

  useLayoutEffect(() => {
    sp.bubble.forEach((b, i) => {
      const active = i === activeThumb && (pressed || focusVisible);
      b.set(showValue === 'always' || (showValue === 'active' && active && !disabled) ? 1 : 0);
    });
  }, [sp, showValue, activeThumb, pressed, focusVisible, disabled]);

  // Springs → DOM, every frame, no React render.
  useLayoutEffect(() => {
    if (!root || !fill) return;
    let width = root.offsetWidth;
    const ro = new ResizeObserver(() => {
      width = root.offsetWidth;
      write();
    });
    ro.observe(root);

    const write = () => {
      const rail = Math.max(0, width - THUMB);
      const pull = sp.pull.get();
      const press = sp.press.get();
      const centers = sp.pos.map((s, i) => THUMB / 2 + s.get() * rail + (i === pullIndex.current ? pull : 0));
      sp.pos.forEach((s, i) => {
        const thumb = thumbs.current[i];
        if (!thumb) return;
        let sx = 1;
        if (!reduced) {
          const speed = Math.abs(s.getVelocity() * rail);
          sx = Math.min(MAX_STRETCH, 1 + speed * STRETCH_PER_SPEED + (i === pullIndex.current ? Math.abs(pull) * 0.012 : 0));
        }
        const x = centers[i] - THUMB / 2;
        thumb.style.setProperty('transform', `translate3d(${x}px, 0, 0) scale(${sx * press}, ${press / sx})`);
        const b = bubbles.current[i];
        const bubble = sp.bubble[i]?.get() ?? 0;
        if (b) {
          b.style.setProperty('transform', `translate3d(${centers[i]}px, 0, 0) translateX(-50%) scale(${0.6 + 0.4 * bubble})`);
          b.style.setProperty('opacity', String(clamp(bubble, 0, 1)));
        }
      });
      const start = centers.length > 1 ? centers[0] : 0;
      const end = centers[centers.length - 1] ?? 0;
      fill.style.setProperty('transform', `translate3d(${start}px, 0, 0) scaleX(${width ? Math.max(0, end - start) / width : 0})`);
    };

    const unsubs = [...sp.pos, ...sp.bubble, sp.pull, sp.press].map((s) => s.subscribe(write));
    write();
    return () => {
      ro.disconnect();
      unsubs.forEach((u) => u());
    };
  }, [root, fill, sp, reduced]);

  // Overdrag: Radix clamps the value, so read the raw pointer to rubber-band past the ends.
  useLayoutEffect(() => {
    if (!root || disabled) return;
    const onDown = () => {
      held.current = true;
      setPressed(true);
      sp.press.set(PRESS_SCALE);
    };
    const onMove = (e: PointerEvent) => {
      if (!held.current) return;
      const rect = root.getBoundingClientRect();
      const rail = rect.width - THUMB;
      const raw = (e.clientX - rect.left - THUMB / 2) / (rail || 1);
      if (raw > 1 || raw < 0) {
        pullIndex.current = raw > 1 ? sp.pos.length - 1 : 0;
        sp.pull.jump(rubberBand((raw > 1 ? raw - 1 : raw) * rail, PULL_RANGE));
      } else if (sp.pull.getTarget() !== 0 || sp.pull.get() !== 0) {
        sp.pull.jump(0);
      }
    };
    const onUp = () => {
      if (!held.current) return;
      held.current = false;
      setPressed(false);
      sp.press.set(1);
      sp.pull.set(0); // softened: wobbles back
    };
    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);
    return () => {
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp);
    };
  }, [root, sp, disabled]);

  const thumbLabel = (i: number) =>
    label === undefined ? undefined : values.length === 1 ? label : `${label} ${i === 0 ? 'minimum' : 'maximum'}`;

  return (
    <RadixSlider.Root
      ref={setRoot}
      value={values}
      onValueChange={(v) => {
        if (valueProp === undefined) setInner(v);
        onValueChange?.(v);
      }}
      onValueCommit={onValueCommit}
      min={min}
      max={max}
      step={step}
      minStepsBetweenThumbs={minStepsBetweenThumbs}
      disabled={disabled}
      name={name}
      className={cn(
        'relative flex h-8 w-full touch-none items-center select-none data-[disabled]:opacity-50',
        disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        className,
      )}
    >
      <RadixSlider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-neutral-200">
        <span ref={setFill} className="absolute inset-0 origin-left bg-neutral-900 will-change-transform" />
      </RadixSlider.Track>

      {values.map((_, i) => (
        <RadixSlider.Thumb
          key={i}
          aria-label={thumbLabel(i)}
          onFocus={(e) => {
            setActiveThumb(i);
            setFocusVisible(e.currentTarget.matches(':focus-visible'));
          }}
          onBlur={() => {
            setActiveThumb(-1);
            setFocusVisible(false);
          }}
          className="block rounded-full opacity-0 outline-none"
          style={{ width: THUMB, height: THUMB }}
        />
      ))}

      {/* What you see. Positioned by springs, not by Radix. */}
      <span aria-hidden className="pointer-events-none absolute inset-0">
        {values.map((v, i) => (
          <span key={i}>
            <span
              ref={(el) => {
                thumbs.current[i] = el;
              }}
              className={cn(
                'absolute top-1/2 left-0 -mt-2.5 rounded-full bg-white shadow-md ring-1 ring-black/10 will-change-transform',
                focusVisible && activeThumb === i && 'ring-2 ring-neutral-900',
              )}
              style={{ width: THUMB, height: THUMB }}
            />
            <span
              ref={(el) => {
                bubbles.current[i] = el;
              }}
              className="absolute bottom-full left-0 mb-1 origin-bottom rounded-md bg-neutral-900 px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-white tabular-nums opacity-0 will-change-transform"
            >
              {formatValue(v)}
            </span>
          </span>
        ))}
      </span>
    </RadixSlider.Root>
  );
}
