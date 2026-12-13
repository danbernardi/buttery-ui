import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import * as RadixRadioGroup from '@radix-ui/react-radio-group';
import { cn } from '../../utils';
import { springValue, springs, useReducedMotion, useResolvedSpring, type SpringConfig, type SpringValue } from '../../motion';

/**
 * Radio group on Radix (roving focus, arrow keys select, form value).
 *
 * Motion: one dot is shared by the whole group. Picking an option sends it
 * travelling to that option's ring, stretching along its path with speed and
 * landing with a small overshoot. Rings squish while pressed. With nothing
 * selected yet, the dot pops in at the first choice instead of travelling.
 */

interface GroupContext {
  value: string | undefined;
  register: (value: string, ring: HTMLElement | null) => void;
  press: (value: string, down: boolean) => void;
  /** Called when an item gets focus: selects it if an arrow key moved focus there. */
  focused: (value: string) => void;
  ringSprings: Map<string, SpringValue>;
  pop: SpringConfig;
}

const RadioContext = createContext<GroupContext | null>(null);

export interface RadioGroupProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: 'vertical' | 'horizontal';
  disabled?: boolean;
  required?: boolean;
  name?: string;
  /** Accessible name of the group. */
  label?: string;
  /** Spring for the travelling dot. Default roomTemp. */
  spring?: SpringConfig;
  className?: string;
  children: ReactNode;
}

const DOT = 10; // px
const STRETCH_PER_SPEED = 0.0012; // dot elongation per px/s
const MAX_STRETCH = 2.2;
const PRESS_SCALE = 0.86;

export function RadioGroup({
  value: valueProp,
  defaultValue,
  onValueChange,
  orientation = 'vertical',
  disabled,
  required,
  name,
  label,
  spring = springs.roomTemp,
  className,
  children,
}: RadioGroupProps) {
  const [inner, setInner] = useState(defaultValue);
  const value = valueProp ?? inner;
  const reduced = useReducedMotion();
  const travel = useResolvedSpring(spring);
  const pop = useResolvedSpring(springs.softened);
  const [sp] = useState(() => ({
    x: springValue(0, travel, { restDelta: 0.2, restSpeed: 2 }),
    y: springValue(0, travel, { restDelta: 0.2, restSpeed: 2 }),
    scale: springValue(0, pop, { restDelta: 0.002, restSpeed: 0.01 }),
  }));
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [dot, setDot] = useState<HTMLSpanElement | null>(null);
  const rings = useRef(new Map<string, HTMLElement>());
  const [ringSprings] = useState(() => new Map<string, SpringValue>());
  const placed = useRef(false);
  const mounted = useRef(false); // after the first layout: a dot placed before then is just there, no pop
  const valueRef = useRef(value);
  const arrowNav = useRef(false);

  useLayoutEffect(() => {
    sp.x.setConfig(travel);
    sp.y.setConfig(travel);
    sp.scale.setConfig(pop);
  }, [sp, travel, pop]);

  /** Center of the selected ring, relative to the group. */
  const target = () => {
    const v = valueRef.current;
    const ring = v === undefined ? undefined : rings.current.get(v);
    if (!root || !ring) return null;
    const r = ring.getBoundingClientRect();
    const g = root.getBoundingClientRect();
    return { x: r.left - g.left + r.width / 2, y: r.top - g.top + r.height / 2 };
  };

  // Selection → dot. The first placement (and any layout change) jumps; a new choice travels.
  const moveDot = (animate: boolean) => {
    const t = target();
    if (!t) {
      sp.scale.set(0);
      return;
    }
    if (!placed.current || !animate) {
      sp.x.jump(t.x);
      sp.y.jump(t.y);
      if (mounted.current) sp.scale.set(1); // first choice: pops in where it lands
      else sp.scale.jump(1); // preselected on load: already there
      placed.current = true;
      return;
    }
    sp.x.set(t.x);
    sp.y.set(t.y);
    sp.scale.set(1);
  };

  useLayoutEffect(() => {
    valueRef.current = value;
    moveDot(true);
    if (root) mounted.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, root]);

  // Re-place without animating when the layout shifts (resize, font load, wrapping).
  // Created once per root: a new observer fires right away, which would snap the dot.
  useLayoutEffect(() => {
    if (!root) return;
    let initial = true;
    const ro = new ResizeObserver(() => {
      if (initial) {
        initial = false;
        return;
      }
      moveDot(false);
    });
    ro.observe(root);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  // Springs → DOM.
  useLayoutEffect(() => {
    if (!dot) return;
    const write = () => {
      const vx = sp.x.getVelocity();
      const vy = sp.y.getVelocity();
      const speed = Math.hypot(vx, vy);
      const stretch = reduced ? 1 : Math.min(MAX_STRETCH, 1 + speed * STRETCH_PER_SPEED);
      const angle = speed > 1 ? Math.atan2(vy, vx) : 0;
      const s = Math.max(0, sp.scale.get());
      dot.style.setProperty(
        'transform',
        `translate3d(${sp.x.get() - DOT / 2}px, ${sp.y.get() - DOT / 2}px, 0) rotate(${angle}rad) scale(${s * stretch}, ${s / stretch})`,
      );
    };
    const unsubs = [sp.x, sp.y, sp.scale].map((v) => v.subscribe(write));
    write();
    return () => unsubs.forEach((u) => u());
  }, [dot, sp, reduced]);

  const select = (v: string) => {
    if (v === valueRef.current) return; // Radix's own arrow-key click may also land: report once
    valueRef.current = v;
    if (valueProp === undefined) setInner(v);
    onValueChange?.(v);
  };

  const ctx: GroupContext = {
    value,
    // Radix selects on arrow focus only if the key is still held when focus lands
    // (it moves focus a tick after keydown), so an instant key tap can miss.
    // Remember that an arrow started this move and select on focus ourselves.
    focused: (v) => {
      if (!arrowNav.current) return;
      arrowNav.current = false;
      select(v);
    },
    register: (v, ring) => {
      if (ring) rings.current.set(v, ring);
      else rings.current.delete(v);
    },
    press: (v, down) => {
      if (disabled || reduced) return;
      ringSprings.get(v)?.set(down ? PRESS_SCALE : 1);
    },
    ringSprings,
    pop,
  };

  return (
    <RadioContext.Provider value={ctx}>
      <RadixRadioGroup.Root
        ref={setRoot}
        value={value ?? ''}
        onValueChange={select}
        onKeyDown={(e) => {
          arrowNav.current = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key);
        }}
        onPointerDown={() => {
          arrowNav.current = false;
        }}
        orientation={orientation}
        disabled={disabled}
        required={required}
        name={name}
        aria-label={label}
        className={cn(
          'relative flex gap-3',
          orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap gap-x-6',
          disabled && 'opacity-50',
          className,
        )}
      >
        {children}
        <span
          ref={setDot}
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 rounded-full bg-neutral-900 will-change-transform"
          style={{ width: DOT, height: DOT, transform: 'scale(0)' }}
        />
      </RadixRadioGroup.Root>
    </RadioContext.Provider>
  );
}

export interface RadioGroupItemProps {
  value: string;
  disabled?: boolean;
  /** Label, next to the ring. Clicking it selects too. */
  children?: ReactNode;
  /** Secondary text under the label. */
  description?: ReactNode;
  className?: string;
}

export function RadioGroupItem({ value, disabled, children, description, className }: RadioGroupItemProps) {
  const ctx = useContext(RadioContext);
  if (!ctx) throw new Error('RadioGroupItem must be used inside <RadioGroup>');
  const { register, press, ringSprings, pop } = ctx;
  const selected = ctx.value === value;
  const [ring, setRing] = useState<HTMLButtonElement | null>(null);
  const [fill, setFill] = useState<HTMLSpanElement | null>(null);
  const [sp] = useState(() => ({
    press: springValue(1, pop, { restDelta: 0.001, restSpeed: 0.01 }),
    fill: springValue(selected ? 1 : 0, springs.fridge, { restDelta: 0.002, restSpeed: 0.01 }),
  }));
  const descriptionId = useId();
  const labelId = useId();

  useLayoutEffect(() => {
    register(value, ring);
    ringSprings.set(value, sp.press);
    return () => {
      register(value, null);
      ringSprings.delete(value);
    };
  }, [register, ringSprings, value, ring, sp]);

  useLayoutEffect(() => {
    sp.fill.set(selected ? 1 : 0);
  }, [sp, selected]);

  useLayoutEffect(() => {
    if (!ring || !fill) return;
    const unsubs = [
      sp.press.subscribe((s) => ring.style.setProperty('transform', `scale(${s})`)),
      sp.fill.subscribe((f) => fill.style.setProperty('opacity', String(Math.min(1, Math.max(0, f))))),
    ];
    return () => unsubs.forEach((u) => u());
  }, [ring, fill, sp]);

  const up = () => press(value, false);

  return (
    <label
      className={cn(
        'flex items-start gap-3 select-none',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
        className,
      )}
      onPointerDown={() => !disabled && press(value, true)}
      onPointerUp={up}
      onPointerLeave={up}
      onPointerCancel={up}
    >
      <RadixRadioGroup.Item
        ref={setRing}
        value={value}
        disabled={disabled}
        // Name from the label text only; the description is attached separately.
        aria-labelledby={children ? labelId : undefined}
        onFocus={() => !disabled && ctx.focused(value)}
        aria-describedby={description ? descriptionId : undefined}
        className={cn(
          'relative mt-px size-5 shrink-0 rounded-full border-[1.5px] border-neutral-300 bg-white outline-none will-change-transform',
          'focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed',
        )}
      >
        {/* Selected: the ring darkens; the shared dot (dark, so it shows in transit) lands in it. */}
        <span ref={setFill} aria-hidden className="absolute -inset-[1.5px] rounded-full border-[1.5px] border-neutral-900 opacity-0" />
      </RadixRadioGroup.Item>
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
