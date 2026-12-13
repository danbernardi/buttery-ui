import {
  Children,
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from '../../utils';
import {
  createVelocityTracker,
  springValue,
  springs,
  useDrag,
  useResolvedSpring,
  type SpringConfig,
  type SpringValue,
} from '../../motion';

/* ------------------------------------------------------------------------------------------------
 * Context
 * ----------------------------------------------------------------------------------------------*/

interface Layout {
  /** Track translateX that brings each slide into place. Decreasing. */
  snaps: number[];
  /** Px between neighboring snaps, to express distance in "slides". */
  step: number;
}

interface CarouselContextValue {
  index: number;
  count: number;
  goTo: (index: number) => void;
  setCount: (count: number) => void;
  /** Track position in px, driven by a spring. */
  position: SpringValue;
  /** Track velocity in px/s, smoothed by its own spring. Feeds slideEffect. */
  velocity: SpringValue;
  getLayout: () => Layout;
  setLayout: (layout: Layout) => void;
  align: 'start' | 'center';
  contentId: string;
  slideEffect?: SlideEffect;
}

const CarouselContext = createContext<CarouselContextValue | null>(null);

function useCarousel() {
  const ctx = useContext(CarouselContext);
  if (!ctx) throw new Error('Carousel parts must be used inside <Carousel>');
  return ctx;
}

/** How far slide i is from being in place, in slides. 0 = active, ±1 = neighbor. */
function distanceOf(layout: Layout, i: number, x: number) {
  return layout.step ? (x - layout.snaps[i]) / layout.step : 0;
}

/**
 * Per-frame style for each slide. `distance` is in slides (0 = in place,
 * negative = to the left). `velocity` is in slides per second, smoothed by
 * `velocitySpring` so velocity-based effects ease in and out (secondary motion)
 * instead of snapping. Return only transform/opacity to stay on the compositor.
 */
export type SlideEffect = (distance: number, velocity: number) => { transform?: string; opacity?: number };

/* ------------------------------------------------------------------------------------------------
 * Carousel
 * ----------------------------------------------------------------------------------------------*/

export interface CarouselProps extends Omit<ComponentPropsWithoutRef<'section'>, 'aria-label'> {
  /** Required: names the carousel for screen readers, e.g. "Featured projects". */
  'aria-label': string;
  index?: number;
  defaultIndex?: number;
  onIndexChange?: (index: number) => void;
  /** Spring for the track. Defaults to `springs.roomTemp`. */
  spring?: SpringConfig;
  /** Where the active slide sits in the viewport. Default 'center'. */
  align?: 'start' | 'center';
  slideEffect?: SlideEffect;
  /**
   * Spring that smooths the velocity passed to slideEffect. Softer = lazier,
   * more fluid lean/tilt effects. Default { stiffness: 120, damping: 20 }.
   */
  velocitySpring?: SpringConfig;
  children: ReactNode;
}

const defaultVelocitySpring: SpringConfig = { stiffness: 120, damping: 20, mass: 1 };

export function Carousel({
  index: indexProp,
  defaultIndex = 0,
  onIndexChange,
  spring = springs.roomTemp,
  align = 'center',
  slideEffect,
  velocitySpring = defaultVelocitySpring,
  className,
  children,
  onKeyDown,
  ...props
}: CarouselProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultIndex);
  const index = indexProp ?? uncontrolled;
  const [count, setCount] = useState(0);
  const contentId = useId();

  const resolved = useResolvedSpring(spring);
  const [position] = useState(() => springValue(0, resolved, { restDelta: 0.1, restSpeed: 1 }));
  const { stiffness, damping, mass } = resolved;
  useEffect(() => position.setConfig({ stiffness, damping, mass }), [position, stiffness, damping, mass]);

  const resolvedVelocity = useResolvedSpring(velocitySpring);
  const [velocity] = useState(() => springValue(0, resolvedVelocity, { restDelta: 1, restSpeed: 5 }));
  const { stiffness: vk, damping: vc, mass: vm } = resolvedVelocity;
  useEffect(() => velocity.setConfig({ stiffness: vk, damping: vc, mass: vm }), [velocity, vk, vc, vm]);

  const layout = useRef<Layout>({ snaps: [], step: 0 });
  const getLayout = () => layout.current;
  const setLayout = (next: Layout) => {
    layout.current = next;
  };

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(count - 1, next));
    if (clamped === index) return;
    setUncontrolled(clamped);
    onIndexChange?.(clamped);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const keys: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: count - 1 };
    if (e.key in keys) {
      e.preventDefault();
      goTo(keys[e.key]);
    }
  };

  return (
    <CarouselContext
      value={{ index, count, goTo, setCount, position, velocity, getLayout, setLayout, align, contentId, slideEffect }}
    >
      <section
        aria-roledescription="carousel"
        className={cn('relative', className)}
        onKeyDown={handleKeyDown}
        {...props}
      >
        {children}
        <div aria-live="polite" aria-atomic className="sr-only">
          {count > 0 && `Slide ${index + 1} of ${count}`}
        </div>
      </section>
    </CarouselContext>
  );
}

/* ------------------------------------------------------------------------------------------------
 * CarouselContent: the draggable viewport + track
 * ----------------------------------------------------------------------------------------------*/

const ItemIndexContext = createContext(0);

/** How far past the ends a drag can pull, as resistance increases (iOS-style). */
function rubberBand(overflow: number, dimension: number, constant = 0.55) {
  return (1 - 1 / ((overflow * constant) / dimension + 1)) * dimension;
}

/** Look ahead this far (seconds) along the release velocity to choose where to land. */
const PROJECTION = 0.2;
/** Px/s above which a flick always moves at least one slide. */
const FLICK_VELOCITY = 400;

export interface CarouselContentProps extends ComponentPropsWithoutRef<'div'> {
  trackClassName?: string;
}

export function CarouselContent({ className, trackClassName, children, ...props }: CarouselContentProps) {
  const { index, goTo, setCount, position, velocity, getLayout, setLayout, align, contentId, slideEffect } = useCarousel();
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children);
  const count = items.length;
  const indexRef = useRef(index);
  useLayoutEffect(() => {
    indexRef.current = index;
  });

  useLayoutEffect(() => setCount(count), [count, setCount]);

  const nearest = (x: number) => {
    const { snaps } = getLayout();
    let best = 0;
    for (let i = 1; i < snaps.length; i++) if (Math.abs(snaps[i] - x) < Math.abs(snaps[best] - x)) best = i;
    return best;
  };

  const dragging = useRef(false);

  // Render: the track follows `position`; the slide effect reads position + smoothed velocity.
  const effectRef = useRef(slideEffect);
  useLayoutEffect(() => {
    effectRef.current = slideEffect;
  });
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let x = 0;
    let v = 0;
    const paint = () => {
      const effect = effectRef.current;
      if (!effect) return;
      const l = getLayout();
      const slides = track.children as HTMLCollectionOf<HTMLElement>;
      for (let i = 0; i < slides.length && i < l.snaps.length; i++) {
        const { transform, opacity } = effect(distanceOf(l, i, x), l.step ? v / l.step : 0);
        slides[i].style.transform = transform ?? '';
        slides[i].style.opacity = opacity === undefined ? '' : String(opacity);
      }
    };
    const unsubPosition = position.subscribe((nextX, rawV) => {
      x = nextX;
      track.style.transform = `translate3d(${x}px, 0, 0)`;
      // While gliding, the smoothed velocity chases the track spring's velocity.
      // (While dragging, the drag loop below feeds it instead.)
      if (effectRef.current && !dragging.current && velocity.getTarget() !== rawV) velocity.set(rawV);
      paint();
    });
    const unsubVelocity = velocity.subscribe((nextV) => {
      v = nextV;
      paint();
    });
    return () => {
      unsubPosition();
      unsubVelocity();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, velocity]);

  // While dragging, the track jumps to the finger (no spring velocity), so measure
  // the drag's own velocity every frame. Holding still decays it to 0.
  const [dragVelocity] = useState(() => createVelocityTracker());
  const feedDragVelocity = (now: number) => {
    if (!dragging.current) return;
    if (effectRef.current) velocity.set(dragVelocity.velocity(now));
    requestAnimationFrame(feedDragVelocity);
  };

  // Measure snap points from the real layout, so any slide size / gap works.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    let first = true;
    const measure = () => {
      const slides = Array.from(track.children) as HTMLElement[];
      const vw = viewport.clientWidth;
      const minX = Math.min(0, vw - track.scrollWidth);
      const snaps = slides.map((s) =>
        align === 'center'
          ? vw / 2 - (s.offsetLeft + s.offsetWidth / 2)
          : Math.max(minX, -s.offsetLeft),
      );
      setLayout({ snaps, step: snaps.length > 1 ? Math.abs(snaps[1] - snaps[0]) : vw });
      const target = snaps[indexRef.current] ?? 0;
      if (first || !dragging.current) position.jump(target);
      first = false;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(viewport);
    for (const child of Array.from(track.children)) ro.observe(child);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, align, count]);

  // Buttons, keys, controlled index: spring to the new slide, momentum preserved.
  useEffect(() => {
    const target = getLayout().snaps[index];
    if (target !== undefined && position.getTarget() !== target) position.set(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, position]);

  const grab = useRef(0);
  const caught = useRef(false);
  useDrag(viewportRef, {
    onPress() {
      // Catch it mid-glide: the track stops under the finger.
      caught.current = Math.abs(position.get() - position.getTarget()) > 1;
      grab.current = position.get();
      position.jump(grab.current);
      dragVelocity.reset();
    },
    onDragStart() {
      dragging.current = true;
      requestAnimationFrame(feedDragVelocity);
    },
    onDrag(offset) {
      const { snaps } = getLayout();
      const max = snaps[0] ?? 0;
      const min = snaps[snaps.length - 1] ?? 0;
      const dim = viewportRef.current?.clientWidth ?? 1;
      const raw = grab.current + offset;
      const x = raw > max ? max + rubberBand(raw - max, dim) : raw < min ? min - rubberBand(min - raw, dim) : raw;
      position.jump(x);
      dragVelocity.add(performance.now(), x);
    },
    onRelease({ dragged, velocity, clientX }) {
      dragging.current = false;
      const { snaps } = getLayout();
      if (!snaps.length) return;
      let next = indexRef.current;

      if (dragged) {
        const x = position.get();
        const from = nearest(x);
        next = nearest(x + velocity * PROJECTION);
        // A quick flick always goes somewhere, even if it wouldn't project past halfway.
        if (next === from && Math.abs(velocity) > FLICK_VELOCITY) next = from - Math.sign(velocity);
        next = Math.max(0, Math.min(snaps.length - 1, next));
        position.set(snaps[next], { velocity });
      } else if (caught.current) {
        // Caught a moving track and let go: "stop here", settle on the nearest slide.
        next = nearest(position.get());
        position.set(snaps[next]);
      } else {
        // A tap on a peeking neighbor goes to it.
        const slides = Array.from(trackRef.current?.children ?? []) as HTMLElement[];
        const hit = slides.findIndex((s) => {
          const r = s.getBoundingClientRect();
          return clientX >= r.left && clientX <= r.right;
        });
        if (hit !== -1 && hit !== indexRef.current) next = hit;
        position.set(snaps[next]);
      }
      goTo(next);
    },
  });

  return (
    <div
      ref={viewportRef}
      // Focusable by click (not a Tab stop), so arrow keys work after touching the carousel.
      tabIndex={-1}
      className={cn('cursor-grab touch-pan-y overflow-hidden outline-none select-none active:cursor-grabbing', className)}
      {...props}
    >
      <div ref={trackRef} id={contentId} className={cn('relative flex gap-4 will-change-transform', trackClassName)}>
        {items.map((child, i) => (
          <ItemIndexContext key={i} value={i}>
            {child}
          </ItemIndexContext>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------
 * CarouselItem
 * ----------------------------------------------------------------------------------------------*/

export function CarouselItem({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  const { index, count } = useCarousel();
  const i = useContext(ItemIndexContext);
  const active = i === index;
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={`${i + 1} of ${count}`}
      // Off-screen slides can't be tabbed into or read; a tap on a peeking one still navigates.
      inert={!active}
      className={cn('min-w-0 shrink-0 basis-full', className)}
      {...props}
    />
  );
}

/* ------------------------------------------------------------------------------------------------
 * Controls
 * ----------------------------------------------------------------------------------------------*/

const controlStyles =
  'inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-900/10 transition-opacity aria-disabled:cursor-default aria-disabled:opacity-30 outline-none focus-visible:ring-2 focus-visible:ring-neutral-900';

const Chevron = ({ flip }: { flip?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function CarouselPrevious({ className, children, ...props }: ComponentPropsWithoutRef<'button'>) {
  const { index, goTo, contentId } = useCarousel();
  return (
    <button
      type="button"
      aria-label="Previous slide"
      aria-controls={contentId}
      // aria-disabled, not disabled: a disabled button drops focus, which would strand keyboard users.
      aria-disabled={index <= 0 || undefined}
      onClick={() => goTo(index - 1)}
      className={cn(controlStyles, className)}
      {...props}
    >
      {children ?? <Chevron />}
    </button>
  );
}

export function CarouselNext({ className, children, ...props }: ComponentPropsWithoutRef<'button'>) {
  const { index, count, goTo, contentId } = useCarousel();
  return (
    <button
      type="button"
      aria-label="Next slide"
      aria-controls={contentId}
      aria-disabled={index >= count - 1 || undefined}
      onClick={() => goTo(index + 1)}
      className={cn(controlStyles, className)}
      {...props}
    >
      {children ?? <Chevron flip />}
    </button>
  );
}

/**
 * One dot per slide. The dots follow the track's spring every frame, so the
 * active pill stretches and slides continuously as you drag.
 */
export function CarouselDots({ className, dotClassName }: { className?: string; dotClassName?: string }) {
  const { index, count, goTo, position, getLayout, contentId } = useCarousel();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return position.subscribe((x) => {
      const dots = el.children as HTMLCollectionOf<HTMLElement>;
      for (let i = 0; i < dots.length; i++) {
        const near = 1 - Math.min(1, Math.abs(distanceOf(getLayout(), i, x)));
        dots[i].firstElementChild?.setAttribute(
          'style',
          `transform: scaleX(${1 + near * 1.5}); opacity: ${0.3 + near * 0.7}`,
        );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, count]);

  return (
    <div ref={ref} className={cn('flex items-center justify-center', className)}>
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Go to slide ${i + 1}`}
          aria-controls={contentId}
          aria-current={i === index ? 'true' : undefined}
          onClick={() => goTo(i)}
          className="group flex h-6 w-5 cursor-pointer items-center justify-center outline-none"
        >
          <span
            className={cn(
              'block size-2 rounded-full bg-neutral-900 group-focus-visible:ring-2 group-focus-visible:ring-neutral-900 group-focus-visible:ring-offset-2',
              dotClassName,
            )}
          />
        </button>
      ))}
    </div>
  );
}
