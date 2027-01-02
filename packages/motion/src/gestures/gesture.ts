import { deferErrors, listeners } from '../listeners.js';
import { animationFrameScheduler, type Scheduler } from '../scheduler.js';
import type { Spring } from '../spring.js';
import { projection, type Deceleration } from '../deceleration.js';
import { velocityTracker } from './velocity.js';

/** The axes a gesture moves along: horizontal, vertical, or both. */
export type GestureAxis = 'x' | 'y' | 'both';

/** An amount along each axis, such as a displacement in px or a velocity in px per second. */
export interface Vector {
  /** Horizontal, positive to the right. */
  x: number;
  /** Vertical, positive downward. */
  y: number;
}

/** The payload of a gesture's `press` event: where the pointer went down. */
export interface GesturePress {
  /** The pointer's horizontal position, in client coordinates. */
  clientX: number;
  /** The pointer's vertical position, in client coordinates. */
  clientY: number;
}

/** Where the pointer is, and how far it has moved since the press. */
export interface GestureMove extends GesturePress {
  /**
   * The pointer's movement since the press, in px. Along a single axis, the other axis
   * reads 0.
   */
  offset: Vector;
}

/** The payload of a gesture's `release` event: how the pointer let go at the end of a drag. */
export interface GestureRelease extends GestureMove {
  /**
   * The pointer's velocity at Release, in px per second, from its movement in the last few
   * frames only: a pointer held still before letting go reads zero.
   */
  velocity: Vector;
  /**
   * The Projection: the offset at which a Coast with this velocity, starting at this offset,
   * would come to Rest. Use it to choose a Snap point.
   */
  projection: Vector;
}

/** The events a {@link Gesture} emits, in the order they can happen, with their payloads. */
export interface GestureEvents {
  /** The pointer went down, before it is known whether this is a tap or a drag. */
  press: GesturePress;
  /**
   * The press landed while one of the `springs` given in the options was moving (a Catch).
   * Fires right after `press`.
   */
  catch: undefined;
  /** The pointer moved past the threshold, along the gesture's axis: a drag began. */
  dragStart: GestureMove;
  /** The pointer moved during a drag; fires right after `dragStart` too. */
  drag: GestureMove;
  /** The pointer let go at the end of a drag (a Release). Carries velocity and Projection. */
  release: GestureRelease;
  /**
   * The pointer let go without having moved past the threshold: a tap, not a drag, so there is
   * no Release. The tap reaches the content inside the element as a click.
   */
  tap: GestureMove;
  /**
   * The gesture ended without a Release: the browser took the pointer over (for example to
   * scroll), or the pointer moved mostly along the other axis before a drag began, so the
   * gesture was given up. Also fires for a lost release: a mouse or pen let go where the element
   * couldn't see it, such as just outside it before a drag began. The gesture then ends when the
   * pointer next moves over the element with no button held, or presses it again. No click is
   * swallowed after a `cancel`.
   */
  cancel: GestureMove;
}

/** Options for {@link gesture}. */
export interface GestureOptions {
  /** The axes the gesture moves along. Defaults to `'both'`. */
  axis?: GestureAxis;
  /**
   * How far, in px, the pointer must move (along the axis, or in any direction for `'both'`)
   * before a press becomes a drag. Below it, the press is a tap and reaches the content
   * inside. Defaults to 5.
   */
  threshold?: number;
  /**
   * The Springs the element follows. A press while any of them is moving fires `catch`.
   */
  springs?: readonly Pick<Spring, 'value' | 'velocity' | 'target'>[];
  /**
   * How slippery the surface is, for the Projection on Release (see {@link Deceleration}):
   * `'slippery'` (the default), `'firm'`, `'sticky'`, or the fraction of velocity kept every
   * millisecond (such as 0.998). In Reduced motion it is `'sticky'`, or this if stickier.
   */
  deceleration?: Deceleration;
  /**
   * Where time comes from, to measure velocity. Defaults to the browser's
   * (`animationFrameScheduler`); a test scheduler makes velocity deterministic.
   */
  scheduler?: Scheduler;
}

/**
 * The part of a pointer event a gesture reads. A DOM `PointerEvent` is one; the package needs
 * no DOM types.
 */
interface PointerInput {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly button: number;
  readonly buttons: number;
  readonly clientX: number;
  readonly clientY: number;
  preventDefault(): void;
  stopPropagation(): void;
}

/**
 * An element a gesture can listen on, such as an `HTMLElement` or `SVGElement`. The package
 * needs no DOM types, so this is the only part of an element it uses.
 */
export interface GestureElement {
  /** Adds a DOM event listener. */
  addEventListener(type: string, listener: (event: PointerInput) => void, capture?: boolean): void;
  /** Removes a DOM event listener. */
  removeEventListener(type: string, listener: (event: PointerInput) => void, capture?: boolean): void;
  /** Sends every later event of the pointer to this element, wherever the pointer goes. */
  setPointerCapture(pointerId: number): void;
}

/**
 * How long after a Release, in milliseconds, a click still counts as the one that ends the drag.
 * A mouse's click comes right after its `pointerup`, a touch's can come some frames later, and
 * most touch drags get none.
 */
const CLICK_WINDOW = 300;

/** A pointer gesture on one element. Create one with {@link gesture}. */
export interface Gesture {
  /**
   * Subscribes `listener` to `event` (see {@link GestureEvents}). Listeners run synchronously,
   * in the order they subscribed. One that throws stops nothing else: the other listeners and
   * the gesture's next events still run, then the browser reports the first error.
   *
   * @returns A function that unsubscribes `listener`.
   */
  on<E extends keyof GestureEvents>(event: E, listener: (payload: GestureEvents[E]) => void): () => void;
  /** Stops listening to the element. Calling it again does nothing. */
  dispose(): void;
}

/**
 * Listens for a pointer gesture on `element`, along x, y or both, telling taps from drags.
 *
 * A press that moves less than the threshold is a tap (`tap`, not `release`): it reaches links
 * and buttons inside the element as usual. Past the threshold it becomes a drag: the element
 * captures the pointer (only then, so taps still click the content), and the click that ends
 * the drag is swallowed. Native dragging of images and links inside is prevented. Along a single axis, a press that
 * moves mostly along the other axis is given up (`cancel`), leaving it to the browser, for
 * example to scroll.
 *
 * Only the click that belongs to a Release is swallowed: the pointer's first one within 300 ms of
 * it, with no new press in between. Any other click reaches the content, such as one from the
 * keyboard at any time, or one after a drag that ended in `cancel`.
 *
 * A mouse or pen can let go outside the element before a drag begins, where the element can't
 * see it. That lost release ends the gesture as a `cancel` once the pointer moves over the
 * element with no button held, so the element never follows a pointer that isn't pressed.
 *
 * Give the element `touch-action` for the axes it drags along (such as `touch-action: pan-y`
 * for `axis: 'x'`), so touch drags are not taken over by scrolling.
 *
 * @param element - The element to listen on.
 * @param options - Axis, threshold, the Springs to Catch, the deceleration for Projection, and
 *   the scheduler to measure time with.
 * @returns The {@link Gesture}, to subscribe to its events and dispose of it.
 *
 * @example
 * const x = spring(0);
 * const drag = gesture(card, { axis: 'x', springs: [x] });
 * let from = 0;
 * drag.on('press', () => (from = x.value));
 * drag.on('catch', () => x.jump(x.value)); // stop it under the pointer
 * drag.on('drag', ({ offset }) => x.jump(from + offset.x));
 * drag.on('release', ({ velocity }) => {
 *   const stops = [0, 300, 600];
 *   x.setTarget(stops[selectSnapPoint(stops, x.value, velocity.x)], { velocity: velocity.x });
 * });
 * drag.on('cancel', () => x.setTarget(from));
 */
export function gesture(
  element: GestureElement,
  { axis = 'both', threshold = 5, springs = [], deceleration, scheduler = animationFrameScheduler }: GestureOptions = {},
): Gesture {
  const events = listeners<GestureEvents>();
  const tracker = velocityTracker();
  let pointerId: number | undefined;
  let start = { x: 0, y: 0 };
  // Where the pointer last was, in case the gesture must be cancelled without an event of its own.
  let last: GestureMove;
  let dragged = false;
  // Until when a click belongs to the last Release, and is swallowed.
  let swallowUntil = -Infinity;

  /** The pointer's movement since the press, along the gesture's axes only. */
  const along = ({ x, y }: Vector): Vector => ({ x: axis === 'y' ? 0 : x, y: axis === 'x' ? 0 : y });
  const move = (e: PointerInput): GestureMove => ({
    clientX: e.clientX,
    clientY: e.clientY,
    offset: along({ x: e.clientX - start.x, y: e.clientY - start.y }),
  });

  const onDown = (e: PointerInput) => {
    if ((pointerId !== undefined && e.pointerId !== pointerId) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // The same pointer pressing again means its earlier release never reached the element
    // (it let go outside before the capture took hold): that gesture is over.
    if (pointerId !== undefined) end('cancel', last);
    pointerId = e.pointerId;
    start = { x: e.clientX, y: e.clientY };
    last = move(e);
    dragged = false;
    // A drag that ended outside the element got no click to swallow; this press's click is its own.
    swallowUntil = -Infinity;
    tracker.reset();
    tracker.add(scheduler.now(), e.clientX, e.clientY);
    events.emit('press', { clientX: e.clientX, clientY: e.clientY });
    if (springs.some((spring) => spring.velocity !== 0 || spring.value !== spring.target)) events.emit('catch', undefined);
  };

  const onMove = (e: PointerInput) => {
    if (e.pointerId !== pointerId) return;
    // No button held: the release never reached the element. A pen in contact can hold another
    // button than the main one, so any button counts.
    if ((e.pointerType === 'mouse' || e.pointerType === 'pen') && e.buttons === 0) return end('cancel', move(e));
    tracker.add(scheduler.now(), e.clientX, e.clientY);
    const current = (last = move(e));
    if (!dragged) {
      const dx = Math.abs(e.clientX - start.x);
      const dy = Math.abs(e.clientY - start.y);
      const distance = axis === 'x' ? dx : axis === 'y' ? dy : Math.hypot(dx, dy);
      if (distance < threshold) return;
      // Mostly moving across the axis: not this gesture.
      if (axis !== 'both' && (axis === 'x' ? dy : dx) > distance) return end('cancel', current);
      dragged = true;
      // Capture only once it is a drag, so taps still click the content underneath.
      try {
        element.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone (released this frame): nothing to capture.
      }
      events.emit('dragStart', current);
    }
    events.emit('drag', current);
  };

  /** Ends the gesture: the pointer let go (`up`), or it was given up or taken over (`cancel`). */
  const end = (type: 'up' | 'cancel', current: GestureMove) => {
    pointerId = undefined;
    if (type === 'cancel') return events.emit('cancel', current);
    if (!dragged) return events.emit('tap', current);
    swallowUntil = scheduler.now() + CLICK_WINDOW;
    const velocity = along(tracker.velocity(scheduler.now()));
    events.emit('release', {
      ...current,
      velocity,
      projection: {
        x: projection(current.offset.x, velocity.x, deceleration),
        y: projection(current.offset.y, velocity.y, deceleration),
      },
    });
  };

  const onUp = (e: PointerInput) => {
    if (e.pointerId === pointerId) end('up', move(e));
  };
  const onCancel = (e: PointerInput) => {
    if (e.pointerId === pointerId) end('cancel', move(e));
  };
  const onClick = (e: PointerInput) => {
    // One from the keyboard or `click()` is no pointer's: its `pointerId` is -1.
    if (e.pointerId === -1 || scheduler.now() > swallowUntil) return;
    swallowUntil = -Infinity;
    e.preventDefault();
    e.stopPropagation();
  };
  // No ghost-image drag of images and links inside.
  const onNativeDrag = (e: PointerInput) => e.preventDefault();

  const handlers = (
    [
      ['pointerdown', onDown, false],
      ['pointermove', onMove, false],
      ['pointerup', onUp, false],
      ['pointercancel', onCancel, false],
      ['click', onClick, true],
      ['dragstart', onNativeDrag, false],
    ] as [string, (e: PointerInput) => void, boolean][]
  ).map(([type, handler, capture]) => {
    // Each runs to its end, with every event it fires, even if a listener throws.
    return [type, (e: PointerInput) => deferErrors(() => handler(e)), capture] as const;
  });
  for (const [type, handler, capture] of handlers) element.addEventListener(type, handler, capture);

  return {
    on: events.on,
    dispose() {
      for (const [type, handler, capture] of handlers) element.removeEventListener(type, handler, capture);
    },
  };
}
