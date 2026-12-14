import { clamp, sides, type Bounds } from '../bounds.js';
import type { Deceleration } from '../deceleration.js';
import type { Scheduler } from '../scheduler.js';
import { listeners } from '../listeners.js';
import type { Spring, SpringResult } from '../spring.js';
import { gesture, type GestureEvents, type GestureElement } from './gesture.js';
import { RESISTANCE, rubberBand } from './rubber-band.js';
import { selectSnapPoint } from './snap.js';

/** One of the two axes a draggable moves along. */
type Axis = 'x' | 'y';

/**
 * How far past a bound an element was dragged, when the Rubber band draws it `drawn` past it,
 * below `range`: the inverse of the Rubber band, x = drawn / (range - drawn), overflow =
 * x · range / 0.55. An element drawn `range` past or more (which a spring can overshoot to)
 * counts as drawn just short of it.
 */
const draggedPast = (drawn: number, range: number) => {
  const d = Math.min(drawn, 0.99 * range);
  return ((d / (range - d)) * range) / RESISTANCE;
};

/**
 * The inverse of {@link rubberBand}: the dragged value that draws the element at `drawn`. A drag
 * that picks up an element resting or caught past a bound starts from here, so it continues
 * from where the element is, with no jump.
 */
const unRubberBand = (drawn: number, { min, max }: Required<Bounds>, range: number) => {
  if (drawn > max) return max + draggedPast(drawn - max, range);
  if (drawn < min) return min - draggedPast(min - drawn, range);
  return drawn;
};

/** Options for {@link draggable}. Give `x`, `y` or both. */
export interface DraggableOptions {
  /** The Spring the element's horizontal position follows, in px. Leave it out to drag along y only. */
  x?: Spring;
  /** The Spring the element's vertical position follows, in px. Leave it out to drag along x only. */
  y?: Spring;
  /**
   * The range each Spring may come to Rest in, per axis. A drag past it meets the Rubber band;
   * a Coast that crosses it springs back to it. An axis with Snap points and no bounds is
   * bounded by its outermost Snap points.
   */
  bounds?: Partial<Record<Axis, Bounds>>;
  /**
   * The positions each Spring may come to Rest at, per axis, in any order. On Release the axis
   * springs to the one {@link selectSnapPoint} picks from its Projection (advancing a step for
   * a flick), with the pointer's velocity. An axis with none Coasts instead.
   */
  snapPoints?: Partial<Record<Axis, readonly number[]>>;
  /**
   * How far, in px, a drag can ever take the element past its bounds (the `range` of
   * {@link rubberBand}), such as the element's size; `false` holds it at the bounds instead.
   * Defaults to 200.
   */
  rubberBand?: number | false;
  /**
   * How slippery the surface is (see {@link Deceleration}): how far a Coast glides, and the
   * Projection Snap points are picked from. Defaults to `'slippery'`. Reduced motion shortens
   * it (see {@link Spring.coast} and `projection()`).
   */
  deceleration?: Deceleration;
  /**
   * The speed, in px per second, above which a Release counts as a flick and advances at least
   * one Snap point (see {@link selectSnapPoint}). Defaults to 500.
   */
  flickVelocity?: number;
  /**
   * How far, in px, the pointer must move before a press becomes a drag (see
   * {@link gesture}). Defaults to 5.
   */
  threshold?: number;
  /**
   * Where time comes from, to measure the pointer's velocity. Give the Springs' own scheduler
   * (a test scheduler makes it all deterministic). Defaults to `animationFrameScheduler`.
   */
  scheduler?: Scheduler;
}

/** The payload of a draggable's `settle` event: the move that settles its Springs. */
export interface DraggableSettle {
  /**
   * Resolves `{ finished: true }` once every Spring has come to Rest at the end of this move,
   * or `{ finished: false }` as soon as one of them is interrupted (a Retarget, a Coast, a Jump
   * or a Catch). It never rejects.
   */
  result: Promise<SpringResult>;
}

/**
 * The events a {@link Draggable} emits: those of its gesture (see {@link GestureEvents}), and
 * `settle`. Every listener runs after the Springs have been moved, so it reads the outcome (on
 * `release`, the Snap point chosen as `target`, or where the Coast will stop).
 */
export interface DraggableEvents extends GestureEvents {
  /**
   * The draggable let go of the Springs and started the move that settles them: after a
   * `release`, after a `tap` that caught them, or after a `cancel` once they were moved or
   * caught. Fires right after that event. Carries the promise of the move.
   */
  settle: DraggableSettle;
}

/** A draggable element. Create one with {@link draggable}. */
export interface Draggable {
  /**
   * Subscribes `listener` to `event` (see {@link DraggableEvents}). Listeners run
   * synchronously, in the order they subscribed.
   *
   * @returns A function that unsubscribes `listener`.
   *
   * @example
   * drag.on('settle', async ({ result }) => {
   *   const { finished } = await result;
   *   if (finished) console.log('at Rest where it was thrown');
   * });
   */
  on<E extends keyof DraggableEvents>(event: E, listener: (payload: DraggableEvents[E]) => void): () => void;
  /** Stops listening to the element. Calling it again does nothing. */
  dispose(): void;
}

/**
 * The promise of a move made of the Springs' `results`: `{ finished: false }` as soon as one of
 * them is, otherwise `{ finished: true }` once all are.
 */
const together = (results: Promise<SpringResult>[]) =>
  new Promise<SpringResult>((resolve) => {
    // One more than there are, taken by the call below, so it never waits on an empty list.
    let unresolved = results.length + 1;
    const oneFinished = () => {
      if (--unresolved === 0) resolve({ finished: true });
    };
    for (const result of results) void result.then(({ finished }) => (finished ? oneFinished() : resolve({ finished })));
    oneFinished();
  });

/**
 * Connects pointer drags on `element` to Springs, for catch → follow → coast → snap in one call.
 *
 * - **Catch**: pressing while a Spring moves stops it under the pointer (a Jump to where it
 *   is), so its pending promise resolves `{ finished: false }`.
 * - **Follow**: dragging moves the Springs with the pointer, on the axes given, with Rubber band
 *   past the bounds. A drag that picks up an element past a bound continues from where it is.
 * - **Release** with Snap points: each axis springs to the Snap point picked from its
 *   Projection, a fast flick advancing at least one step, with the pointer's velocity handed to
 *   the Spring (a Velocity handoff).
 * - **Release** with none: each axis Coasts on the pointer's velocity, and springs back to a
 *   bound it crosses.
 *
 * A tap that caught a moving element settles it as a still Release would: on the nearest Snap
 * point, or back within its bounds. A tap on a resting element leaves it be, and reaches the
 * content inside as a click. A cancelled gesture settles as a still Release.
 *
 * It only moves the Springs: draw the element from them (see `draw`). Their values are in px of
 * pointer movement, so draw them as a translation. In Reduced motion, the drag itself is
 * unchanged; Coasts and Projections are shorter.
 *
 * @param element - The element to drag. Give it `touch-action: none` (or `pan-y` for x only,
 *   `pan-x` for y only), so touch drags are not taken over by scrolling.
 * @param options - The Springs per axis, bounds, Snap points, Rubber band, deceleration,
 *   flick velocity, threshold and scheduler (see {@link DraggableOptions}).
 * @returns The {@link Draggable}, to subscribe to its events (such as `settle`, with the
 *   promise of the move that settles it) and dispose of it.
 *
 * @example
 * // A window that docks in a corner of a 600×400 area: the one its Release heads for, or the
 * // next one along for a Flick.
 * const pos = group({ x: 0, y: 0 });
 * draw(win, pos.springs, ({ x, y }) => ({ transform: `translate(${x.value}px, ${y.value}px)` }));
 * const drag = draggable(win, { ...pos.springs, snapPoints: { x: [0, 600], y: [0, 400] } });
 * // Later: drag.dispose();
 */
export function draggable(
  element: GestureElement,
  {
    x,
    y,
    bounds = {},
    snapPoints = {},
    rubberBand: range = 200,
    deceleration,
    flickVelocity,
    threshold,
    scheduler,
  }: DraggableOptions,
): Draggable {
  const axes = (['x', 'y'] as const).flatMap((axis) => {
    const spring = axis === 'x' ? x : y;
    if (!spring) return [];
    const points = snapPoints[axis];
    const span = points?.length ? { min: Math.min(...points), max: Math.max(...points) } : {};
    const limits = sides(bounds[axis] ?? span);
    /** Where the element is drawn when dragged to `value`. */
    const drawnAt = (value: number) => (range === false ? clamp(value, limits) : rubberBand(value, limits, range));
    /** Where the element was dragged to, when drawn at `drawn`. */
    const draggedTo = (drawn: number) => (range === false ? drawn : unRubberBand(drawn, limits, range));
    /** Lets go of this axis at `velocity`: off to a Snap point, or Coasting within the bounds. */
    const settle = (velocity: number) => {
      if (!points?.length) return spring.coast({ velocity, deceleration, bounds: limits });
      const i = selectSnapPoint(points, spring.value, velocity, { deceleration, flickVelocity });
      return spring.setTarget(points[i], { velocity });
    };
    // `from`: where the Spring was at the press.
    return [{ axis, spring, drawnAt, draggedTo, settle, from: 0 }];
  });

  const g = gesture(element, {
    axis: x ? (y ? 'both' : 'x') : 'y',
    threshold,
    springs: axes.map((a) => a.spring),
    deceleration,
    scheduler,
  });
  const events = listeners<DraggableEvents>();
  // Whether the pointer has moved the Springs (a drag) or stopped them (a Catch) since the
  // press: only then do they settle when it lets go.
  let held = false;
  /**
   * Passes the gesture's `type` events on to the draggable's listeners, once `handle` has moved
   * the Springs. A handle that settles them returns the promise of that move, which `settle`
   * then carries, right after the event.
   */
  const pass = <E extends keyof GestureEvents>(
    type: E,
    handle: (payload: GestureEvents[E]) => Promise<SpringResult> | void = () => {},
  ) =>
    g.on(type, (payload) => {
      const result = handle(payload);
      // A gesture event's payload is the draggable's too: DraggableEvents extends GestureEvents.
      events.emit(type, payload as DraggableEvents[E]);
      if (result) events.emit('settle', { result });
    });
  /** Settles every axis at the velocity given for it, if held: the promise of that move. */
  const letGo = (velocity: Partial<Record<Axis, number>>) => {
    if (!held) return;
    held = false;
    return together(axes.map((a) => a.settle(velocity[a.axis] ?? 0)));
  };
  pass('press', () => {
    held = false;
    for (const a of axes) a.from = a.spring.value;
  });
  pass('catch', () => {
    held = true;
    for (const a of axes) a.spring.jump(a.from);
  });
  pass('dragStart');
  pass('drag', ({ offset }) => {
    held = true;
    for (const a of axes) a.spring.jump(a.drawnAt(a.draggedTo(a.from) + offset[a.axis]));
  });
  pass('release', ({ velocity }) => letGo(velocity));
  // A tap that caught it lets go with no throw.
  pass('tap', () => letGo({}));
  // The browser took over, or the gesture went the other way: no throw, it settles as if let go still.
  pass('cancel', () => letGo({}));
  return { on: events.on, dispose: g.dispose };
}
