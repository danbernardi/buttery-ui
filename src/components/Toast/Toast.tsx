import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as RadixToast from '@radix-ui/react-toast';
import { cn } from '../../utils';
import { springValue, springs, useDrag, useResolvedSpring, type SpringConfig, type SpringValue } from '../../motion';
import { ToastContext, type ToastApi, type ToastOptions } from './context';

export type { ToastAction, ToastApi, ToastOptions } from './context';

/**
 * Toast stack on Radix Toast (live-region announcements, timers that pause on
 * hover and focus, F8 to jump to the stack, Escape to close).
 *
 * Motion: new toasts spring in and push the stack back. Collapsed, older
 * toasts tuck behind the newest as scaled-down cards; hover or focus fans
 * them out into a list. Swipe a toast sideways to dismiss it: release
 * velocity carries into the exit, and the rest close the gap.
 */

export type ToasterPosition = 'bottom-right' | 'bottom-center' | 'bottom-left' | 'top-right' | 'top-center' | 'top-left';

export interface ToasterProps {
  children?: ReactNode;
  position?: ToasterPosition;
  /** Ms before a toast dismisses itself. Default 5000. */
  duration?: number;
  /** Toasts shown while collapsed; the rest wait behind a "+N more" pill and show when fanned out. Default 3. */
  visibleToasts?: number;
  /** Max height of the fanned-out list before it scrolls, in px. Default 400. */
  expandedHeight?: number;
  /** Spring for the stack (enter, reflow, fan out, scroll). Default roomTemp. */
  spring?: SpringConfig;
  /** Accessible label of the stack. `{hotkey}` is replaced. Default "Notifications ({hotkey})". */
  label?: string;
  /** Class for the stack's list element. */
  className?: string;
  /** Class for each toast card. */
  toastClassName?: string;
}

interface ToastRecord extends ToastOptions {
  id: string;
  open: boolean;
}

interface Springs {
  y: SpringValue;
  scale: SpringValue;
  opacity: SpringValue;
  /** Opacity of the card's content: hidden on cards tucked behind the front one. */
  content: SpringValue;
  /** Opacity of a dark overlay that shades tucked cards. */
  tint: SpringValue;
  x: SpringValue;
}

interface Flags {
  height: number;
  exiting: boolean;
  swiped: boolean;
  dragging: boolean;
}

type Entry = Springs & { flags: Flags };

const GAP = 12; // between toasts when fanned out
const PEEK = 8; // how much of each tucked card shows above the one in front
const TINT_STEP = 0.08; // each tucked card is shaded this much darker, like it's in the front card's shadow
const SCALE_STEP = 0.05; // each tucked card is this much smaller
const EXIT_DRIFT = 10; // px a closing toast sinks toward the screen edge
const PROJECTION = 0.2; // s of release velocity to project when deciding a swipe
const SCROLL_PROJECTION = 0.3; // s of release velocity to coast when flicking the list
const SWIPE_COMMIT = 0.45; // fraction of the width a projected swipe must reach
const FLICK_VELOCITY = 500; // px/s that dismisses regardless of distance
const SWIPE_EXIT_SPRING: SpringConfig = { stiffness: 185, damping: 27 };
const HEADER_GAP = 8; // between the stack and its header
const HEADER_HEIGHT = 28;
const EDGE_FADE = 24; // px past the scroll window's edge over which a toast fades out

const POSITIONS: Record<ToasterPosition, string> = {
  'bottom-right': 'bottom-4 right-4',
  'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2',
  'bottom-left': 'bottom-4 left-4',
  'top-right': 'top-4 right-4',
  'top-center': 'top-4 left-1/2 -translate-x-1/2',
  'top-left': 'top-4 left-4',
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Past an edge, movement is resisted more the further it goes. */
function rubberBand(value: number, min: number, max: number, dimension: number) {
  const band = (d: number) => (1 - 1 / ((d * 0.55) / dimension + 1)) * dimension;
  if (value < min) return min - band(min - value);
  if (value > max) return max + band(value - max);
  return value;
}

/** Shared between the stack and its toasts; read in frame callbacks, never in render. */
interface View {
  expanded: boolean;
  /** How far the fanned-out list is scrolled, in px from the newest toast. */
  scroll: number;
  maxScroll: number;
  /** Height of the scroll window; toasts fade as they cross it. */
  limit: number;
  scrolling: boolean;
}

interface Motion {
  /** Follow the finger exactly (scroll drag). */
  jump?: boolean;
  /** Carry a release velocity into the list's springs (px/s, screen y). */
  velocity?: number;
}

export function Toaster({
  children,
  position = 'bottom-right',
  duration = 5000,
  visibleToasts = 3,
  expandedHeight = 400,
  spring = springs.roomTemp,
  label,
  className,
  toastClassName,
}: ToasterProps) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [viewport, setViewport] = useState<HTMLOListElement | null>(null);
  const [header, setHeader] = useState<HTMLDivElement | null>(null);
  const [more, setMore] = useState<HTMLDivElement | null>(null);
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const registry = useRef(new Map<string, Entry>());
  const order = useRef<ToastRecord[]>([]);
  const nextId = useRef(0);
  const hover = useRef({ pointer: false, focus: false, touch: false });
  const view = useRef<View>({ expanded: false, scroll: 0, maxScroll: 0, limit: expandedHeight, scrolling: false });
  const scrollGrab = useRef(0);
  const resolved = useResolvedSpring(spring);
  const fade = useResolvedSpring(springs.fridge);
  const [hs] = useState(() => ({
    y: springValue(0, resolved, { restDelta: 0.5, restSpeed: 5 }),
    more: springValue(0, fade, { restDelta: 0.005, restSpeed: 0.01 }),
    bar: springValue(0, fade, { restDelta: 0.005, restSpeed: 0.01 }),
  }));
  const isTop = position.startsWith('top');
  // The stack grows away from the screen edge: up (negative y) at the bottom.
  const dir = isTop ? 1 : -1;

  const api = useMemo<ToastApi>(
    () => ({
      toast(options) {
        const id = options.id ?? `toast-${++nextId.current}`;
        setToasts((ts) => [...ts.filter((t) => t.id !== id), { ...options, id, open: true }]);
        return id;
      },
      dismiss(id) {
        setToasts((ts) => ts.map((t) => (id === undefined || t.id === id ? { ...t, open: false } : t)));
      },
    }),
    [],
  );

  const remove = useCallback((id: string) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  /** Point every spring at where it belongs now. Cheap; call on any change. */
  const relayout = useCallback(
    (motion: Motion = {}) => {
      const entries = registry.current;
      const v = view.current;
      const live = order.current.filter((t) => t.open).reverse(); // front first
      const anyDragging = [...entries.values()].some((e) => e.flags.dragging);
      const expanded = hover.current.pointer || hover.current.focus || hover.current.touch || anyDragging || v.scrolling;
      const heights = live.map((t) => entries.get(t.id)?.flags.height ?? 0);
      const frontHeight = heights[0] ?? 0;
      const total = heights.reduce((sum, h, i) => sum + h + (i ? GAP : 0), 0);

      v.expanded = expanded;
      // The window ends at a toast boundary, so at rest no card straddles the edge.
      // Never smaller than the collapsed stack, which it also clips.
      const room = Math.min(expandedHeight, window.innerHeight - 96);
      const fitted = heights.reduce(
        (acc, h, i) => {
          const next = acc.sum + h + (i ? GAP : 0);
          return acc.done || (i > 0 && next > room) ? { ...acc, done: true } : { sum: next, done: false };
        },
        { sum: 0, done: false },
      ).sum;
      const collapsedExtent = frontHeight + Math.max(0, Math.min(live.length, visibleToasts) - 1) * PEEK;
      v.limit = Math.max(fitted, collapsedExtent) || room;
      v.maxScroll = expanded ? Math.max(0, total - v.limit) : 0;
      if (!v.scrolling) v.scroll = clamp(v.scroll, 0, v.maxScroll);

      /** How visible a toast is right now given where it sits relative to the scroll window. */
      const windowFadeNow = (e: Entry) => {
        const near = dir * e.y.get();
        const far = near + e.flags.height * e.scale.get();
        return Math.min(clamp(1 + (v.limit - far) / EDGE_FADE, 0, 1), clamp(1 + near / EDGE_FADE, 0, 1));
      };

      let offset = 0;
      live.forEach((t, i) => {
        const e = entries.get(t.id);
        if (!e) return;
        let y: number;
        let scale: number;
        let shown: boolean;
        if (expanded) {
          y = dir * (offset - v.scroll);
          scale = 1;
          shown = true; // fanned out, every toast is reachable by scrolling
        } else {
          scale = Math.max(0, 1 - i * SCALE_STEP);
          // Line up the card's far edge PEEK px past the one in front; never past the screen edge.
          y = dir * Math.max(0, frontHeight + i * PEEK - e.flags.height * scale);
          shown = i < visibleToasts;
        }
        offset += e.flags.height + GAP;
        if (motion.jump) e.y.jump(y);
        else e.y.set(y, motion.velocity === undefined ? undefined : { velocity: motion.velocity });
        e.scale.set(scale);
        // Already out of view and about to be hidden: nothing to fade, so don't let it
        // reappear as it slides back through the window while folding up.
        if (!shown && windowFadeNow(e) < 0.5) e.opacity.jump(0);
        else e.opacity.set(shown ? 1 : 0);
        e.content.set(expanded || i === 0 ? 1 : 0);
        e.tint.set(expanded ? 0 : Math.min(i, visibleToasts - 1) * TINT_STEP);
      });

      for (const t of order.current) {
        const e = entries.get(t.id);
        if (!e || t.open || e.flags.exiting) continue;
        e.flags.exiting = true;
        e.opacity.set(0);
        if (!e.flags.swiped) {
          e.scale.set(e.scale.getTarget() - 0.06);
          e.y.set(e.y.getTarget() - dir * EXIT_DRIFT);
        }
      }

      // Header: "+N more" while collapsed, "N notifications · Clear all" while fanned out.
      const hidden = Math.max(0, live.length - visibleToasts);
      const extent = expanded ? Math.min(total, v.limit) : live.length ? frontHeight + Math.min(live.length - 1, visibleToasts - 1) * PEEK : 0;
      const showMore = !expanded && hidden > 0;
      const showBar = expanded && live.length > 1;
      hs.y.set(dir * (extent + HEADER_GAP));
      hs.more.set(showMore ? 1 : 0);
      hs.bar.set(showBar ? 1 : 0);

      // The list is the hover target: size it to the stack (and its header) so
      // the gaps between fanned-out toasts don't count as leaving.
      const headerSpace = showMore || showBar ? HEADER_GAP + HEADER_HEIGHT : 0;
      viewport?.style.setProperty('height', `${extent + headerSpace}px`);
    },
    [dir, visibleToasts, expandedHeight, viewport, hs],
  );

  useLayoutEffect(() => {
    order.current = toasts;
    relayout();
  }, [toasts, relayout]);

  useLayoutEffect(() => {
    hs.y.setConfig(resolved);
  }, [hs, resolved]);

  // Header springs to the DOM.
  useLayoutEffect(() => {
    if (!header || !more || !bar) return;
    const unsubs = [
      hs.y.subscribe((y) => header.style.setProperty('transform', `translate3d(0, ${y}px, 0)`)),
      hs.more.subscribe((o) => {
        more.style.setProperty('opacity', String(o));
        more.style.setProperty('pointer-events', hs.more.getTarget() ? '' : 'none');
      }),
      hs.bar.subscribe((o) => {
        bar.style.setProperty('opacity', String(o));
        bar.style.setProperty('pointer-events', hs.bar.getTarget() ? '' : 'none');
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [header, more, bar, hs]);

  // Hover, focus and wheel. Native listeners: the toasts are portaled into the
  // list, and React routes synthetic events through the component tree, not the DOM.
  useEffect(() => {
    if (!viewport || !header) return;
    const region = viewport.parentElement ?? viewport; // Radix's wrapper, with its focus proxies
    const inside = (n: EventTarget | null) => n instanceof Node && (region.contains(n) || header.contains(n));
    const set = (key: keyof typeof hover.current, value: boolean) => {
      if (hover.current[key] === value) return;
      hover.current[key] = value;
      relayout();
    };
    const onEnter = (e: PointerEvent) => e.pointerType !== 'touch' && set('pointer', true);
    const onLeave = (e: PointerEvent) => e.pointerType !== 'touch' && !inside(e.relatedTarget) && set('pointer', false);
    // Touch has no hover: a tap on the stack fans it out, a tap elsewhere folds it.
    const onDocDown = (e: PointerEvent) => e.pointerType === 'touch' && set('touch', inside(e.target));
    const onFocusIn = () => set('focus', true);
    const onFocusOut = (e: FocusEvent) => !inside(e.relatedTarget) && set('focus', false);
    const onWheel = (e: WheelEvent) => {
      const v = view.current;
      if (!v.expanded || v.maxScroll <= 0) return;
      e.preventDefault();
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      // Scrolling toward the far end of the stack reveals older toasts.
      v.scroll = clamp(v.scroll + dir * delta, 0, v.maxScroll);
      relayout();
    };
    const targets: HTMLElement[] = [viewport, header];
    for (const t of targets) {
      t.addEventListener('pointerenter', onEnter);
      t.addEventListener('pointerleave', onLeave);
      t.addEventListener('wheel', onWheel, { passive: false });
    }
    region.addEventListener('focusin', onFocusIn);
    region.addEventListener('focusout', onFocusOut);
    header.addEventListener('focusin', onFocusIn);
    header.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', onDocDown, true);
    return () => {
      for (const t of targets) {
        t.removeEventListener('pointerenter', onEnter);
        t.removeEventListener('pointerleave', onLeave);
        t.removeEventListener('wheel', onWheel);
      }
      region.removeEventListener('focusin', onFocusIn);
      region.removeEventListener('focusout', onFocusOut);
      header.removeEventListener('focusin', onFocusIn);
      header.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerdown', onDocDown, true);
    };
  }, [viewport, header, relayout, dir]);

  // Drag the fanned-out list vertically to scroll it; flick to coast.
  useDrag(
    viewport,
    {
      onPress: () => {
        scrollGrab.current = view.current.scroll;
      },
      onDragStart: () => {
        const v = view.current;
        if (v.expanded && v.maxScroll > 0) v.scrolling = true;
      },
      onDrag: (offset) => {
        const v = view.current;
        if (!v.scrolling) return;
        // Dragging toward the screen edge pulls older toasts into view.
        v.scroll = rubberBand(scrollGrab.current - dir * offset, 0, v.maxScroll, v.limit);
        relayout({ jump: true });
      },
      onRelease: ({ velocity }) => {
        const v = view.current;
        if (!v.scrolling) return;
        v.scrolling = false;
        v.scroll = clamp(v.scroll - dir * velocity * SCROLL_PROJECTION, 0, v.maxScroll);
        relayout({ velocity });
      },
    },
    { axis: 'y' },
  );

  const ctx = useMemo(() => ({ registry, view, relayout, remove, dir }), [relayout, remove, dir]);
  const liveCount = toasts.filter((t) => t.open).length;
  const hiddenCount = Math.max(0, liveCount - visibleToasts);

  return (
    <ToastContext.Provider value={api}>
      <RadixToast.Provider duration={duration} label="Notification">
        {children}
        {toasts.map((t, i) => (
          <ToastItem
            key={t.id}
            record={t}
            z={i + 1}
            ctx={ctx}
            spring={spring}
            onDismiss={api.dismiss}
            className={toastClassName}
            isTop={isTop}
          />
        ))}
        <RadixToast.Viewport
          ref={setViewport}
          label={label}
          className={cn(
            'fixed z-50 m-0 w-[356px] max-w-[calc(100vw-2rem)] list-none p-0 outline-none',
            POSITIONS[position],
            className,
          )}
        />
        {/* Outside Radix's list so Tab reaches it after the last toast. */}
        <div
          ref={setHeader}
          className={cn(
            'fixed z-50 w-[356px] max-w-[calc(100vw-2rem)] will-change-transform',
            POSITIONS[position],
          )}
          style={{ height: HEADER_HEIGHT }}
        >
          <div ref={setMore} aria-hidden className="absolute inset-0 flex justify-center opacity-0" style={{ alignItems: isTop ? 'flex-start' : 'flex-end' }}>
            <span className="rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-xs font-medium text-neutral-600 shadow-sm">
              +{hiddenCount} more
            </span>
          </div>
          <div ref={setBar} className="absolute inset-0 flex items-center justify-between px-1 opacity-0">
            <span className="text-xs font-medium text-neutral-500" aria-live="off">
              {liveCount} notifications
            </span>
            <button
              type="button"
              tabIndex={liveCount > 1 ? 0 : -1}
              onClick={() => api.dismiss()}
              className="cursor-pointer rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-neutral-700 shadow-sm ring-1 ring-neutral-200 backdrop-blur hover:bg-white hover:text-neutral-900"
            >
              Clear all
            </button>
          </div>
        </div>
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}

/* ------------------------------------------------------------------------------------------------
 * One toast
 * ----------------------------------------------------------------------------------------------*/

interface StackContext {
  registry: React.RefObject<Map<string, Entry>>;
  view: React.RefObject<View>;
  relayout: (motion?: Motion) => void;
  remove: (id: string) => void;
  dir: number;
}

interface ToastItemProps {
  record: ToastRecord;
  z: number;
  ctx: StackContext;
  spring: SpringConfig;
  onDismiss: (id: string) => void;
  className?: string;
  isTop: boolean;
}

function ToastItem({ record, z, ctx, spring, onDismiss, className, isTop }: ToastItemProps) {
  const { id, open, title, description, action, duration } = record;
  const resolved = useResolvedSpring(spring);
  const exitSpring = useResolvedSpring(SWIPE_EXIT_SPRING);
  const fade = useResolvedSpring(springs.fridge);
  const precise = { restDelta: 0.5, restSpeed: 5 };
  const [sp] = useState<Springs>(() => ({
    y: springValue(0, resolved, precise),
    scale: springValue(1, resolved, { restDelta: 0.001, restSpeed: 0.01 }),
    opacity: springValue(0, fade, { restDelta: 0.005, restSpeed: 0.01 }),
    content: springValue(1, fade, { restDelta: 0.005, restSpeed: 0.01 }),
    tint: springValue(0, fade, { restDelta: 0.002, restSpeed: 0.01 }),
    x: springValue(0, resolved, precise),
  }));
  const flags = useRef<Flags>({ height: 0, exiting: false, swiped: false, dragging: false });
  // Radix portals the card into the viewport a render after us: track it as state.
  const [el, setEl] = useState<HTMLLIElement | null>(null);
  const [inner, setInner] = useState<HTMLDivElement | null>(null);
  const [shade, setShade] = useState<HTMLDivElement | null>(null);
  const openRef = useRef(open);
  const grab = useRef(0);
  const { registry, view, relayout, remove, dir } = ctx;

  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  useLayoutEffect(() => {
    sp.y.setConfig(resolved);
    sp.scale.setConfig(resolved);
  }, [sp, resolved]);

  // Write springs to the DOM, register with the stack, and enter from the screen edge.
  useLayoutEffect(() => {
    if (!el || !inner || !shade) return;
    const f = flags.current;
    const entries = registry.current;
    const v = { y: 0, s: 1, o: 0, c: 1, x: 0 };
    const write = () => {
      el.style.setProperty('transform', `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.s})`);
      // Fade with swipe distance, on top of the stack's own opacity.
      const swipeFade = 1 - Math.min(1, Math.abs(v.x) / (el.offsetWidth || 1)) * 0.8;
      // Fade toasts out as they scroll past either end of the fanned-out list's window.
      const near = dir * v.y; // distance from the screen edge to the toast's near side
      const far = near + f.height * v.s;
      // Always on, so toasts scrolled out of view stay hidden while the stack
      // folds back up instead of flashing in. Entering toasts fade in over the
      // last EDGE_FADE px as they cross the screen edge.
      const vw = view.current;
      const farFade = clamp(1 + (vw.limit - far) / EDGE_FADE, 0, 1);
      const nearFade = clamp(1 + near / EDGE_FADE, 0, 1);
      const windowFade = Math.min(farFade, nearFade);
      el.style.setProperty('opacity', String(v.o * swipeFade * windowFade));
      // Clickable as soon as it starts entering; not once it's hidden, scrolled away, or on its way out.
      // (The screen-edge fade doesn't count while settled at the edge: an entering toast is clickable at once.)
      const scrolledAway = farFade < 0.5 || (vw.scroll > 0 && nearFade < 0.5);
      el.style.setProperty('pointer-events', sp.opacity.getTarget() === 0 || scrolledAway ? 'none' : '');
      inner.style.setProperty('opacity', String(v.c));
    };
    const unsubs = [
      sp.y.subscribe((y) => ((v.y = y), write())),
      sp.scale.subscribe((s) => ((v.s = s), write())),
      sp.x.subscribe((x) => ((v.x = x), write())),
      sp.content.subscribe((c) => ((v.c = c), write())),
      sp.tint.subscribe((t) => shade.style.setProperty('opacity', String(t))),
      sp.opacity.subscribe((o, vel) => {
        v.o = o;
        write();
        if (!openRef.current && o < 0.01 && vel === 0) remove(id);
      }),
    ];

    f.height = el.offsetHeight;
    sp.y.jump(-dir * (f.height + 16)); // just off the edge it grows from
    entries.set(id, { ...sp, flags: f });
    relayout();

    const ro = new ResizeObserver(() => {
      if (el.offsetHeight === f.height) return;
      f.height = el.offsetHeight;
      relayout();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      unsubs.forEach((u) => u());
      entries.delete(id);
      relayout();
    };
  }, [el, inner, shade, sp, id, dir, registry, view, relayout, remove]);

  useDrag(el, {
    onPress: () => {
      grab.current = sp.x.get();
    },
    onDragStart: () => {
      if (!openRef.current) return;
      flags.current.dragging = true;
      sp.x.setConfig(resolved);
      relayout(); // keep the stack fanned out while a toast is held
    },
    onDrag: (offset) => {
      if (!flags.current.dragging) return;
      sp.x.jump(grab.current + offset);
    },
    onRelease: ({ dragged, velocity }) => {
      if (!dragged || !flags.current.dragging) return;
      flags.current.dragging = false;
      const x = sp.x.get();
      const width = el?.offsetWidth ?? 356;
      const projected = x + velocity * PROJECTION;
      const flicked = Math.abs(velocity) > FLICK_VELOCITY && Math.sign(velocity) === Math.sign(x);
      if (Math.abs(projected) > width * SWIPE_COMMIT || flicked) {
        const side = Math.sign(flicked ? velocity : projected);
        flags.current.swiped = true;
        sp.x.setConfig(exitSpring);
        sp.x.set(side * (width + 48), { velocity });
        onDismiss(id);
      } else {
        sp.x.set(0, { velocity });
      }
      relayout();
    },
  });

  return (
    <RadixToast.Root
      ref={setEl}
      forceMount
      open={open}
      onOpenChange={(next) => !next && onDismiss(id)}
      duration={duration}
      // Radix's own swipe runs in its pointermove handler; cancelling the event turns it off.
      onPointerMove={(e) => e.preventDefault()}
      style={{ zIndex: z, transform: 'translate3d(0, 0, 0)', opacity: 0 }}
      className={cn(
        'absolute inset-x-0 cursor-grab rounded-2xl border border-neutral-200 bg-white p-4 shadow-lg outline-none will-change-transform',
        'focus-visible:ring-2 focus-visible:ring-neutral-900 active:cursor-grabbing',
        isTop ? 'top-0 origin-top' : 'bottom-0 origin-bottom',
        className,
      )}
    >
      <div ref={setShade} aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] bg-neutral-900 opacity-0" />
      <div ref={setInner} className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <RadixToast.Title className="text-sm font-medium text-neutral-900">{title}</RadixToast.Title>
          {description && (
            <RadixToast.Description className="mt-0.5 text-sm text-neutral-500">{description}</RadixToast.Description>
          )}
        </div>
        {action && (
          <RadixToast.Action
            altText={action.altText ?? action.label}
            onClick={action.onClick}
            className="shrink-0 cursor-pointer rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-white hover:bg-neutral-700"
          >
            {action.label}
          </RadixToast.Action>
        )}
        <RadixToast.Close
          aria-label="Close"
          className="-mt-1 -mr-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
        >
          <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </RadixToast.Close>
      </div>
    </RadixToast.Root>
  );
}
