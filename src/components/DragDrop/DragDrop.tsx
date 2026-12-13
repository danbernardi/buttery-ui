import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { DragDropContext, ItemContext, useDragDrop, type DismissDirection, type DropzoneItems } from './context';
export type { DismissDirection, DropzoneItems } from './context';
import { cn } from '../../utils';
import {
  createVelocityTracker,
  springValue,
  springs,
  useReducedMotion,
  useResolvedSpring,
  type SpringConfig,
  type SpringValue,
} from '../../motion';

/**
 * Drag and drop between dropzones, with every layout change animated by springs.
 *
 * Items stay in normal flow and their order lives in your state (`items`). After
 * each render we measure where every item landed and FLIP it: jump its offset
 * back to where it was on screen, then spring the offset to 0. Sorting, adding,
 * dismissing and moving between zones all animate the same way, and an item
 * that's displaced mid-animation keeps its velocity.
 *
 * Springs live in a registry keyed by item id (not component state), so an
 * item keeps its motion when React remounts it in another zone.
 */


/* ------------------------------------------------------------------------------------------------
 * Registry
 * ----------------------------------------------------------------------------------------------*/

interface Layout {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Entry {
  id: string;
  label: string;
  el: HTMLElement | null;
  layout: Layout | null;
  /** Offset from the item's layout position, px. */
  x: SpringValue;
  y: SpringValue;
  /** Lift on pickup. */
  scale: SpringValue;
  /** Lean into horizontal drag speed, deg. */
  tilt: SpringValue;
  /** 0 = present, 1 = gone. Drives enter and exit. */
  presence: SpringValue;
  exit: DismissDirection | null;
  committed: boolean;
  unsubscribe: () => void;
}

const LAYOUT_SPRING = springs.roomTemp;
const LIFT_SPRING = springs.softened;
const TILT_SPRING: SpringConfig = { stiffness: 120, damping: 20, mass: 1 };
const PRESENCE_SPRING = springs.roomTemp;
const DRAG_THRESHOLD = 5;
/** Px outside a dropzone that still counts as dropping into it. */
const ZONE_REACH = 96;
const LIFT_SCALE = 1.04;
/**
 * Slide exits get a softer spring than everything else (critically damped, about
 * 2/3 the speed of roomTemp), so the card is seen leaving instead of vanishing.
 * Gone in ~300ms. Duration scales with 1/sqrt(stiffness); keep damping at
 * 2*sqrt(stiffness) to stay bounce-free.
 */
const SLIDE_EXIT_SPRING: SpringConfig = { stiffness: 185, damping: 27, mass: 1 };
/**
 * The removal is committed once an exiting item is this far gone. It has faded
 * to invisible by then, so unmounting it doesn't pop. Slides fade over almost
 * their whole travel; scale is tiny by 0.7 anyway.
 */
const EXIT_COMMIT: Record<DismissDirection, number> = { scale: 0.7, left: 0.9, right: 0.9 };

/** Document position from the offset chain, which ignores transforms. */
function measure(el: HTMLElement): Layout {
  let x = 0;
  let y = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** Move a spring's value by `delta` without changing its velocity, then head back to 0. */
function displace(s: SpringValue, delta: number) {
  const velocity = s.getVelocity();
  s.jump(s.get() + delta);
  s.set(0, { velocity });
}

function locate(items: DropzoneItems, id: string) {
  for (const zone of Object.keys(items)) {
    const index = items[zone].indexOf(id);
    if (index !== -1) return { zone, index };
  }
  return null;
}

function moveItem(items: DropzoneItems, id: string, zone: string, index: number): DropzoneItems {
  const next: DropzoneItems = {};
  for (const z of Object.keys(items)) next[z] = items[z].filter((i) => i !== id);
  next[zone] = [...next[zone].slice(0, index), id, ...next[zone].slice(index)];
  return next;
}

function removeItem(items: DropzoneItems, id: string): DropzoneItems {
  const next: DropzoneItems = {};
  for (const z of Object.keys(items)) next[z] = items[z].filter((i) => i !== id);
  return next;
}

/* ------------------------------------------------------------------------------------------------
 * Context
 * ----------------------------------------------------------------------------------------------*/

/* ------------------------------------------------------------------------------------------------
 * DragDrop
 * ----------------------------------------------------------------------------------------------*/

export interface DragDropProps {
  /** Item ids per dropzone id, in order. */
  items: DropzoneItems;
  /** Called with the new arrangement on every move, drop, cancel and dismiss. */
  onItemsChange: (items: DropzoneItems) => void;
  /** Called once a dismissed item has animated out and been removed. */
  onDismiss?: (id: string) => void;
  children: ReactNode;
}

interface Drag {
  id: string;
  keyboard: boolean;
  origin: { zone: string; index: number };
  /** Pointer drags: where the item was grabbed, relative to its top-left. */
  grabX: number;
  grabY: number;
  pageX: number;
  pageY: number;
}

export function DragDrop({ items, onItemsChange, onDismiss, children }: DragDropProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const instructionsId = useId();
  const reduced = useReducedMotion();

  // Everything the imperative controller needs, kept current without re-subscribing.
  const latest = useRef({ items, onItemsChange, onDismiss, reduced });
  useLayoutEffect(() => {
    latest.current = { items, onItemsChange, onDismiss, reduced };
  });

  const [controller] = useState(() => {
    const entries = new Map<string, Entry>();
    const zones = new Map<string, { el: HTMLElement | null; label: string }>();
    let drag: Drag | null = null;
    let mounted = false;
    let focusAfterRender: string | null = null;
    const vx = createVelocityTracker();
    const vy = createVelocityTracker();

    const spring = (config: SpringConfig, initial = 0) =>
      springValue(initial, latest.current.reduced ? springs.fridge : config, { restDelta: 0.05, restSpeed: 0.5 });

    const emit = (next: DropzoneItems) => {
      latest.current.items = next; // optimistic, until the new props arrive
      latest.current.onItemsChange(next);
    };

    const paint = (entry: Entry) => {
      const el = entry.el;
      if (!el) return;
      const p = Math.min(1, Math.max(0, entry.presence.get()));
      let tx = entry.x.get();
      let s = entry.scale.get();
      let opacity = 1;
      if (entry.exit === 'left' || entry.exit === 'right') {
        tx += (entry.exit === 'left' ? -1 : 1) * p * ((entry.layout?.w ?? 300) + 40);
        opacity = Math.max(0, 1 - p / EXIT_COMMIT[entry.exit]);
      } else if (entry.exit === 'scale') {
        s *= 1 - p;
        opacity = Math.max(0, 1 - p / EXIT_COMMIT.scale);
      } else if (p > 0) {
        // Entering
        s *= 1 - 0.25 * p;
        opacity = 1 - p;
      }
      el.style.transform = `translate3d(${tx}px, ${entry.y.get()}px, 0) rotate(${entry.tilt.get()}deg) scale(${s})`;
      el.style.opacity = opacity === 1 ? '' : String(opacity);
      // Stay on top while dragged and while flying home.
      const moving = drag?.id === entry.id || Math.abs(entry.x.get()) > 0.5 || Math.abs(entry.y.get()) > 0.5;
      el.style.zIndex = drag?.id === entry.id ? '20' : moving ? '10' : '';

      if (entry.exit && !entry.committed && p >= EXIT_COMMIT[entry.exit]) {
        entry.committed = true;
        const where = locate(latest.current.items, entry.id);
        if (where && entry.el?.contains(document.activeElement)) {
          const zone = latest.current.items[where.zone];
          focusAfterRender = zone[where.index + 1] ?? zone[where.index - 1] ?? null;
        }
        emit(removeItem(latest.current.items, entry.id));
        latest.current.onDismiss?.(entry.id);
      }
    };

    const entryFor = (id: string, label: string) => {
      let entry = entries.get(id);
      if (!entry) {
        const e: Entry = {
          id,
          label,
          el: null,
          layout: null,
          x: spring(LAYOUT_SPRING),
          y: spring(LAYOUT_SPRING),
          scale: spring(LIFT_SPRING, 1),
          tilt: spring(TILT_SPRING),
          presence: spring(PRESENCE_SPRING),
          exit: null,
          committed: false,
          unsubscribe: () => {},
        };
        const unsubs = [e.x, e.y, e.scale, e.tilt, e.presence].map((s) => s.subscribe(() => paint(e)));
        e.unsubscribe = () => unsubs.forEach((u) => u());
        entries.set(id, e);
        entry = e;
      }
      entry.label = label;
      return entry;
    };

    const zoneLabel = (zone: string) => zones.get(zone)?.label ?? zone;
    const announce = (text: string) => setAnnouncement(text);
    const describe = (id: string) => {
      const where = locate(latest.current.items, id);
      if (!where) return '';
      return `position ${where.index + 1} of ${latest.current.items[where.zone].length} in ${zoneLabel(where.zone)}`;
    };

    /** Pin the dragged item under the pointer, given its current layout position. */
    const pin = (entry: Entry) => {
      if (!drag || drag.keyboard || !entry.layout) return;
      entry.x.jump(drag.pageX - drag.grabX - entry.layout.x);
      entry.y.jump(drag.pageY - drag.grabY - entry.layout.y);
    };

    /** Which slot is the dragged item over? Reorder if it changed. */
    const resort = (clientX: number, clientY: number) => {
      if (!drag) return;
      const entry = entries.get(drag.id);
      const items = latest.current.items;
      const current = locate(items, drag.id);
      if (!entry?.layout || !current) return;

      // The zone under the pointer, or failing that the nearest one within reach
      // (e.g. the empty space below a short column). Otherwise stay put.
      let zone = current.zone;
      let best = ZONE_REACH;
      for (const [id, z] of zones) {
        const r = z.el?.getBoundingClientRect();
        if (!r) continue;
        const dx = Math.max(r.left - clientX, 0, clientX - r.right);
        const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
        const distance = Math.hypot(dx, dy);
        if (distance <= best) {
          best = distance;
          zone = id;
        }
      }
      for (const [id, z] of zones) z.el?.toggleAttribute('data-over', id === zone);
      if (!items[zone]) return;

      const center = drag.pageY - drag.grabY + entry.layout.h / 2;
      const index = items[zone].filter((other) => {
        if (other === drag!.id) return false;
        // Measure fresh: the page may have shifted since the last render.
        const el = entries.get(other)?.el;
        const l = el ? measure(el) : null;
        return !!l && l.y + l.h / 2 < center;
      }).length;
      if (zone !== current.zone || index !== current.index) emit(moveItem(items, drag.id, zone, index));
    };

    const feedTilt = () => {
      if (!drag || drag.keyboard) return;
      const entry = entries.get(drag.id);
      if (entry && !latest.current.reduced) {
        entry.tilt.set(Math.max(-6, Math.min(6, vx.velocity(performance.now()) * 0.005)));
      }
      requestAnimationFrame(feedTilt);
    };

    const pickUp = (id: string, keyboard: boolean, pageX = 0, pageY = 0) => {
      const entry = entries.get(id);
      const origin = locate(latest.current.items, id);
      if (!entry?.layout || !origin || entry.exit) return;
      drag = {
        id,
        keyboard,
        origin,
        // Grab relative to where the item is on screen right now (it may be mid-animation).
        grabX: pageX - (entry.layout.x + entry.x.get()),
        grabY: pageY - (entry.layout.y + entry.y.get()),
        pageX,
        pageY,
      };
      vx.reset();
      vy.reset();
      if (!latest.current.reduced) entry.scale.set(LIFT_SCALE);
      setDraggingId(id);
      announce(`Picked up ${entry.label}, ${describe(id)}.`);
      if (!keyboard) requestAnimationFrame(feedTilt);
    };

    const drop = (velocityX = 0, velocityY = 0, cancelled = false) => {
      if (!drag) return;
      const entry = entries.get(drag.id);
      const id = drag.id;
      if (cancelled) emit(moveItem(latest.current.items, id, drag.origin.zone, drag.origin.index));
      drag = null;
      for (const z of zones.values()) z.el?.removeAttribute('data-over');
      if (entry) {
        // Velocity handoff: the throw carries into the spring home.
        entry.x.set(0, { velocity: velocityX });
        entry.y.set(0, { velocity: velocityY });
        entry.scale.set(1);
        entry.tilt.set(0);
      }
      setDraggingId(null);
      announce(cancelled ? `Cancelled. ${entry?.label} returned to ${describe(id)}.` : `Dropped ${entry?.label}, ${describe(id)}.`);
    };

    return {
      entries,
      registerItem(id: string, label: string, el: HTMLElement | null) {
        const entry = entryFor(id, label);
        entry.el = el;
        if (el) paint(entry);
      },
      registerZone(id: string, label: string, el: HTMLElement | null) {
        if (el) zones.set(id, { el, label });
        else if (zones.get(id)?.el) zones.set(id, { el: null, label });
      },

      /** After every render: FLIP everything that moved. */
      afterRender() {
        const ids = new Set(Object.values(latest.current.items).flat());
        for (const [id, entry] of entries) {
          if (!entry.el) {
            if (!ids.has(id)) {
              entry.unsubscribe();
              entries.delete(id);
            }
            continue;
          }
          const next = measure(entry.el);
          const prev = entry.layout;
          entry.layout = next;
          if (drag?.id === id && !drag.keyboard) {
            pin(entry);
          } else if (prev) {
            const dx = prev.x - next.x;
            const dy = prev.y - next.y;
            if (Math.abs(dx) > 0.5) displace(entry.x, dx);
            if (Math.abs(dy) > 0.5) displace(entry.y, dy);
          } else if (mounted) {
            // New item: spring in.
            entry.presence.jump(1);
            entry.presence.set(0);
          }
          paint(entry);
        }
        mounted = true;

        // Keep keyboard focus on the dragged item across remounts (zone changes).
        const focusId = drag?.keyboard ? drag.id : focusAfterRender;
        focusAfterRender = null;
        const target = focusId ? entries.get(focusId)?.el : null;
        if (target && document.activeElement !== target) target.focus();
      },

      onItemPointerDown(id: string, e: ReactPointerEvent<HTMLElement>) {
        if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
        // Let buttons, links and fields inside an item work normally.
        if ((e.target as HTMLElement).closest('button, a, input, textarea, select, [contenteditable="true"]')) return;
        const startX = e.pageX;
        const startY = e.pageY;
        const pointerId = e.pointerId;
        let started = false;

        const move = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;
          if (!started) {
            if (Math.hypot(ev.pageX - startX, ev.pageY - startY) < DRAG_THRESHOLD) return;
            started = true;
            pickUp(id, false, startX, startY);
            if (!drag) return end(ev);
          }
          if (!drag) return;
          ev.preventDefault();
          drag.pageX = ev.pageX;
          drag.pageY = ev.pageY;
          vx.add(performance.now(), ev.pageX);
          vy.add(performance.now(), ev.pageY);
          const entry = entries.get(id);
          if (entry) pin(entry);
          resort(ev.clientX, ev.clientY);
        };
        const end = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return;
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', end);
          window.removeEventListener('pointercancel', end);
          if (started && drag) {
            const now = performance.now();
            drop(vx.velocity(now), vy.velocity(now), ev.type === 'pointercancel');
          }
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
      },

      onItemKeyDown(id: string, e: ReactKeyboardEvent<HTMLElement>) {
        if (e.target !== e.currentTarget) return; // keys inside buttons etc. are theirs
        const pick = e.key === ' ' || e.key === 'Enter';
        if (!drag) {
          if (pick) {
            e.preventDefault();
            pickUp(id, true);
          }
          return;
        }
        if (drag.id !== id || !drag.keyboard) return;
        const items = latest.current.items;
        const where = locate(items, id);
        if (!where) return;
        const zoneIds = Object.keys(items);
        const z = zoneIds.indexOf(where.zone);
        let next: { zone: string; index: number } | null = null;

        if (e.key === 'ArrowUp') next = { zone: where.zone, index: Math.max(0, where.index - 1) };
        else if (e.key === 'ArrowDown') next = { zone: where.zone, index: Math.min(items[where.zone].length - 1, where.index + 1) };
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const zone = zoneIds[z + (e.key === 'ArrowLeft' ? -1 : 1)];
          if (zone) next = { zone, index: Math.min(where.index, items[zone].length) };
        } else if (pick) {
          e.preventDefault();
          return drop();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          return drop(0, 0, true);
        } else return;

        e.preventDefault();
        if (next && (next.zone !== where.zone || next.index !== where.index)) {
          emit(moveItem(items, id, next.zone, next.index));
          announce(`${entries.get(id)?.label}, ${describe(id)}.`);
        }
      },

      dismiss(id: string, direction: DismissDirection = 'scale') {
        const entry = entries.get(id);
        if (!entry || entry.exit) return;
        if (drag?.id === id) drop();
        entry.exit = direction;
        if (direction !== 'scale' && !latest.current.reduced) entry.presence.setConfig(SLIDE_EXIT_SPRING);
        entry.presence.set(1);
        announce(`Removed ${entry.label}.`);
      },
    };
  });

  useLayoutEffect(() => controller.afterRender());

  return (
    <DragDropContext
      value={{
        registerItem: controller.registerItem,
        registerZone: controller.registerZone,
        onItemPointerDown: controller.onItemPointerDown,
        onItemKeyDown: controller.onItemKeyDown,
        dismiss: controller.dismiss,
        draggingId,
        instructionsId,
      }}
    >
      {children}
      <p id={instructionsId} className="sr-only">
        Press space to pick up. Use arrow keys to move, left and right to change list. Press space to drop, or escape to cancel.
      </p>
      <div aria-live="assertive" aria-atomic className="sr-only">
        {announcement}
      </div>
    </DragDropContext>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Dropzone
 * ----------------------------------------------------------------------------------------------*/

export interface DropzoneProps extends Omit<ComponentPropsWithoutRef<'div'>, 'id'> {
  /** Key of this zone in `items`. */
  id: string;
  /** Names the zone for screen readers and announcements, e.g. "To do". */
  label: string;
  /** Classes for the inner list that holds the items (layout, gap, min height). */
  listClassName?: string;
}

/** Critically damped: the zone grows and shrinks with its cards but never overshoots. */
const ZONE_SPRING: SpringConfig = { stiffness: 320, damping: 36, mass: 1 };

/**
 * A list items can be dropped into. Its height follows its content on a spring,
 * so it resizes with the cards instead of snapping ahead of them.
 * Style the drag-over state with `data-[over]:`.
 */
export function Dropzone({ id, label, className, listClassName, children, ...props }: DropzoneProps) {
  const { registerZone } = useDragDrop();
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const resolved = useResolvedSpring(ZONE_SPRING);
  const [height] = useState(() => springValue(0, resolved, { restDelta: 0.5, restSpeed: 5 }));
  const { stiffness, damping, mass } = resolved;
  useLayoutEffect(() => height.setConfig({ stiffness, damping, mass }), [height, stiffness, damping, mass]);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    // Outer height = content + the outer's own padding and border (border-box).
    const target = () => {
      const cs = getComputedStyle(outer);
      const chrome = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'] as const;
      return inner.offsetHeight + chrome.reduce((sum, k) => sum + parseFloat(cs[k]), 0);
    };
    const unsubscribe = height.subscribe((h) => {
      outer.style.height = `${h}px`;
    });
    height.jump(target());
    const observer = new ResizeObserver(() => height.set(target()));
    observer.observe(inner);
    return () => {
      unsubscribe();
      observer.disconnect();
    };
  }, [height]);

  return (
    <div
      ref={(el) => {
        outerRef.current = el;
        registerZone(id, label, el);
      }}
      className={cn(
        'rounded-2xl bg-neutral-100 p-2 transition-[box-shadow,background-color]',
        'data-[over]:bg-neutral-200/70 data-[over]:ring-2 data-[over]:ring-neutral-900/15',
        className,
      )}
      {...props}
    >
      <div ref={innerRef} role="list" aria-label={label} className={cn('flex min-h-20 flex-col gap-2', listClassName)}>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Draggable
 * ----------------------------------------------------------------------------------------------*/

export interface DraggableProps extends Omit<ComponentPropsWithoutRef<'div'>, 'id'> {
  id: string;
  /** Short name for announcements, e.g. the task title. */
  label: string;
}

export function Draggable({ id, label, className, onPointerDown, onKeyDown, ...props }: DraggableProps) {
  const { registerItem, onItemPointerDown, onItemKeyDown, draggingId, instructionsId } = useDragDrop();
  const dragging = draggingId === id;
  return (
    <ItemContext value={id}>
      <div
        ref={(el) => registerItem(id, label, el)}
        role="listitem"
        tabIndex={0}
        aria-roledescription="draggable item"
        aria-describedby={instructionsId}
        data-dragging={dragging || undefined}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          if (!e.defaultPrevented) onItemPointerDown(id, e);
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (!e.defaultPrevented) onItemKeyDown(id, e);
        }}
        className={cn(
          'relative cursor-grab touch-none rounded-xl bg-white p-3 shadow-sm ring-1 ring-neutral-900/5 select-none will-change-transform',
          'transition-shadow data-[dragging]:cursor-grabbing data-[dragging]:shadow-xl',
          'outline-none focus-visible:ring-2 focus-visible:ring-neutral-900',
          className,
        )}
        {...props}
      />
    </ItemContext>
  );
}
