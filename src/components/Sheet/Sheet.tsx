import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { cn } from '../../utils';
import { springValue, springs, useDrag, useReducedMotion, useResolvedSpring, type SpringConfig } from '../../motion';

/**
 * Bottom sheet on Radix Dialog (focus trap, Escape, screen reader semantics).
 *
 * Only the grip at the top drags the sheet; the body scrolls on its own.
 * Fling down to close, flick up to expand, or drag slowly and it settles on
 * the nearest snap point. Release velocity seeds the spring, the backdrop
 * fades with the sheet's position, and the grip pill stretches with speed.
 */

/* ------------------------------------------------------------------------------------------------
 * Context
 * ----------------------------------------------------------------------------------------------*/

interface SheetContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  present: boolean;
  setPresent: (present: boolean) => void;
  snapPoints: number[];
  snap: number;
  setSnap: (index: number) => void;
  dismissible: boolean;
}

const SheetContext = createContext<SheetContextValue | null>(null);

function useSheet() {
  const ctx = useContext(SheetContext);
  if (!ctx) throw new Error('Sheet parts must be used inside <Sheet>');
  return ctx;
}

/* ------------------------------------------------------------------------------------------------
 * Sheet
 * ----------------------------------------------------------------------------------------------*/

export interface SheetProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Heights the sheet rests at, smallest first. Numbers up to 1 are fractions
   * of the viewport height; larger numbers are px. Default [0.5, 0.92].
   */
  snapPoints?: number[];
  /** Snap point to open at. Default 0 (the smallest). */
  defaultSnap?: number;
  onSnapChange?: (index: number) => void;
  /** Whether dragging down past the smallest snap point closes the sheet. Default true. */
  dismissible?: boolean;
  children: ReactNode;
}

export function Sheet({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  snapPoints = [0.5, 0.92],
  defaultSnap = 0,
  onSnapChange,
  dismissible = true,
  children,
}: SheetProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultOpen);
  const open = openProp ?? uncontrolled;
  // Mounted while open or while animating closed.
  const [present, setPresent] = useState(open);
  const [snap, setSnapState] = useState(defaultSnap);
  if (open && !present) setPresent(true);

  const setOpen = (next: boolean) => {
    if (next) setSnapState(defaultSnap);
    setUncontrolled(next);
    onOpenChange?.(next);
  };
  const setSnap = (index: number) => {
    setSnapState(index);
    onSnapChange?.(index);
  };

  return (
    <SheetContext value={{ open, setOpen, present, setPresent, snapPoints, snap, setSnap, dismissible }}>
      <RadixDialog.Root open={open} onOpenChange={setOpen}>
        {children}
      </RadixDialog.Root>
    </SheetContext>
  );
}

export const SheetTrigger = RadixDialog.Trigger;
export const SheetClose = RadixDialog.Close;

/* ------------------------------------------------------------------------------------------------
 * SheetContent
 * ----------------------------------------------------------------------------------------------*/

const PROJECTION = 0.2; // s of release velocity to look ahead
const FLICK_VELOCITY = 500; // px/s: a flick always moves at least one stop
const CLOSED_GAP = 24; // px below the viewport when closed, so the shadow is gone too

const toPx = (point: number, viewport: number) => (point <= 1 ? point * viewport : point);

function rubberBand(overflow: number, dimension: number, constant = 0.55) {
  return (1 - 1 / ((overflow * constant) / dimension + 1)) * dimension;
}

export interface SheetContentProps extends Omit<ComponentPropsWithoutRef<typeof RadixDialog.Content>, 'forceMount'> {
  /** Spring for the sheet. Defaults to `springs.melted`: heavy, for big surfaces. */
  spring?: SpringConfig;
  /** 'full' spans the viewport edge to edge (default); 'contained' is centered with a max width. */
  width?: 'full' | 'contained';
  overlayClassName?: string;
  gripClassName?: string;
}

/** Rendered only while open or animating closed, so its effects see the real DOM. */
export function SheetContent(props: SheetContentProps) {
  const { present } = useSheet();
  return present ? <SheetContentImpl {...props} /> : null;
}

function SheetContentImpl({
  spring = springs.melted,
  width = 'full',
  className,
  overlayClassName,
  gripClassName,
  children,
  style,
  ...props
}: SheetContentProps) {
  const { open, setOpen, setPresent, snapPoints, snap, setSnap, dismissible } = useSheet();
  // Element state, not refs: Radix's Portal mounts its children a beat after us,
  // so effects must re-run once the elements actually exist.
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [grip, setGrip] = useState<HTMLButtonElement | null>(null);
  const [pill, setPill] = useState<HTMLSpanElement | null>(null);
  const reduced = useReducedMotion();
  const resolved = useResolvedSpring(spring);

  const [viewport, setViewport] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight));
  useEffect(() => {
    const onResize = () => setViewport(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Geometry: the sheet is as tall as its largest snap point and slides along y.
  const heights = snapPoints.map((p) => Math.min(viewport, toPx(p, viewport)));
  const sheetHeight = Math.max(...heights);
  const snapYs = heights.map((h) => sheetHeight - h); // translateY for each snap point
  const closedY = sheetHeight + CLOSED_GAP;

  const [y] = useState(() => springValue(closedY, resolved, { restDelta: 0.5, restSpeed: 5 }));
  const { stiffness, damping, mass } = resolved;
  useLayoutEffect(() => y.setConfig({ stiffness, damping, mass }), [y, stiffness, damping, mass]);

  const geometry = useRef({ snapYs, closedY, open, reduced, sheetHeight });
  useLayoutEffect(() => {
    geometry.current = { snapYs, closedY, open, reduced, sheetHeight };
  });

  // Render every frame: sheet position, backdrop, grip stretch. Unmount once closed and at rest.
  useLayoutEffect(() => {
    if (!content || !overlay || !pill) return;
    return y.subscribe((value, velocity) => {
      const g = geometry.current;
      content.style.transform = `translate3d(0, ${value}px, 0)`;
      // Backdrop: fully dim at or above the smallest snap point, fading out toward closed.
      const lowest = g.snapYs[0];
      overlay.style.opacity = String(Math.min(1, Math.max(0, 1 - (value - lowest) / (g.closedY - lowest))));
      // The grip pill stretches with speed, thinning to keep its volume.
      const sx = g.reduced ? 1 : Math.min(1.8, 1 + Math.abs(velocity) * 0.0004);
      pill.style.transform = `scale(${sx}, ${1 / sx})`;
      if (!g.open && Math.abs(value - g.closedY) < 1 && velocity === 0) setPresent(false);
    });
  }, [y, setPresent, content, overlay, pill]);

  // Open, close and snap changes: spring there, keeping momentum if mid-flight.
  useLayoutEffect(() => {
    const target = open ? snapYs[Math.min(snap, snapYs.length - 1)] : closedY;
    if (y.getTarget() !== target) y.set(target);
    // Let the body scroll to its end even when part of the sheet is below the screen.
    content?.style.setProperty('--sheet-offscreen', `${Math.max(0, target)}px`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, snap, y, content, sheetHeight, ...snapYs]);

  // Grip drag.
  const grab = useRef(0);
  const caught = useRef(false);
  const stops = () => {
    const g = geometry.current;
    return dismissible ? [...g.snapYs, g.closedY] : g.snapYs;
  };
  const nearest = (value: number, list: number[]) =>
    list.reduce((best, s, i) => (Math.abs(s - value) < Math.abs(list[best] - value) ? i : best), 0);

  useDrag(
    grip,
    {
      onPress() {
        caught.current = Math.abs(y.get() - y.getTarget()) > 1;
        grab.current = y.get();
        y.jump(grab.current);
      },
      onDrag(offset) {
        const top = geometry.current.snapYs[geometry.current.snapYs.length - 1];
        const raw = grab.current + offset;
        y.jump(raw < top ? top - rubberBand(top - raw, geometry.current.sheetHeight) : raw);
      },
      onRelease({ dragged, velocity }) {
        const list = stops();
        const current = y.get();
        if (!dragged) {
          // A tap that caught it mid-flight settles on the nearest stop; a plain tap is handled by onClick.
          if (caught.current) {
            const i = Math.min(nearest(current, list), geometry.current.snapYs.length - 1);
            y.set(geometry.current.snapYs[i]);
            if (i !== snap) setSnap(i);
          }
          return;
        }
        const from = nearest(current, list);
        let to = nearest(current + velocity * PROJECTION, list);
        // velocity > 0 is downward: toward larger y, which is later in the list.
        if (to === from && Math.abs(velocity) > FLICK_VELOCITY) to = from + (velocity > 0 ? 1 : -1);
        to = Math.max(0, Math.min(list.length - 1, to));
        y.set(list[to], { velocity }); // velocity handoff
        if (dismissible && to === list.length - 1) setOpen(false);
        else if (to !== snap) setSnap(to);
      },
    },
    { axis: 'y' },
  );

  const cycle = () => {
    if (caught.current) {
      caught.current = false;
      return;
    }
    setSnap((snap + 1) % snapPoints.length);
  };

  return (
    <RadixDialog.Portal forceMount>
      <RadixDialog.Overlay
        ref={setOverlay}
        forceMount
        className={cn('fixed inset-0 bg-black/40 opacity-0', overlayClassName)}
      />
      <RadixDialog.Content
        ref={setContent}
        forceMount
        data-snap={snap}
        // Focus the sheet itself on open (title gets announced), not the grip.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          content?.focus();
        }}
        className={cn(
          'fixed inset-x-0 bottom-0 z-10 flex flex-col rounded-t-3xl bg-white shadow-2xl outline-none will-change-transform',
          width === 'contained' && 'mx-auto max-w-xl',
          className,
        )}
        style={{ height: sheetHeight, transform: `translate3d(0, ${closedY}px, 0)`, ...style }}
        {...props}
      >
        <button
          ref={setGrip}
          type="button"
          aria-label={`Resize sheet, ${snap + 1} of ${snapPoints.length}`}
          onClick={cycle}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const next = snap + step;
            if (next >= 0 && next < snapPoints.length) setSnap(next);
          }}
          className={cn(
            'flex h-7 w-full shrink-0 cursor-grab touch-none items-center justify-center rounded-t-3xl outline-none active:cursor-grabbing',
            'group focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-inset',
            gripClassName,
          )}
        >
          <span ref={setPill} className="block h-1.5 w-10 rounded-full bg-neutral-300 transition-colors group-hover:bg-neutral-400" />
        </button>
        {children}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Parts
 * ----------------------------------------------------------------------------------------------*/

export function SheetHeader({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div className={cn('shrink-0 px-6 pb-3', className)} {...props} />;
}

export function SheetTitle({ className, ...props }: ComponentPropsWithoutRef<typeof RadixDialog.Title>) {
  return <RadixDialog.Title className={cn('text-lg font-semibold text-neutral-900', className)} {...props} />;
}

export function SheetDescription({ className, ...props }: ComponentPropsWithoutRef<typeof RadixDialog.Description>) {
  return <RadixDialog.Description className={cn('mt-0.5 text-sm text-neutral-500', className)} {...props} />;
}

/** The scrollable body. Scrolling here never moves the sheet; only the grip does. */
export function SheetBody({ className, style, ...props }: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-6', className)}
      // Extra bottom room equal to the part of the sheet below the screen at this snap point.
      style={{ paddingBottom: 'calc(var(--sheet-offscreen, 0px) + 24px)', ...style }}
      {...props}
    />
  );
}
