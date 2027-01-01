import { draw } from '../draw.js';
import { group, type Group, type GroupOptions } from '../group.js';
import { deferErrors } from '../listeners.js';
import type { SpringSetting } from '../settings.js';
import type { SpringResult } from '../spring.js';

/** Options for {@link layout}: the same as for {@link group}, given to every Spring of its Layout delta. */
export type LayoutOptions = GroupOptions;

/**
 * An element's viewport box: where it is on screen, in px, in viewport coordinates and without
 * its transform. Scrolling moves it; it doesn't change the element's Layout box.
 */
export interface Box {
  /** Distance from the viewport's left edge to the box's left edge, in px. */
  left: number;
  /** Distance from the viewport's top edge to the box's top edge, in px. */
  top: number;
  /** The box's width, in px. */
  width: number;
  /** The box's height, in px. */
  height: number;
}

/** The keys of a Layout delta's Springs. */
export type LayoutKey = 'x' | 'y' | 'width' | 'height';

/**
 * An element as {@link layout} walks up from it to read the scroll offsets above it: an
 * `Element`, or an `HTMLElement`, whose `offsetParent` an absolutely positioned one follows.
 */
export interface LayoutNode {
  /** The element it sits in; `null` at the top. */
  readonly parentElement: LayoutNode | null;
  /** The positioned element an absolutely positioned element is placed in, if it has one. */
  readonly offsetParent?: LayoutNode | null;
  /** How far it is scrolled horizontally, in px. */
  readonly scrollLeft: number;
  /** How far it is scrolled vertically, in px. */
  readonly scrollTop: number;
}

/**
 * What {@link layout} needs of an element, such as an `HTMLElement`: its viewport box, an inline
 * style it draws its transform to, and what it walks up to read the scroll offsets above it. The
 * core needs no DOM types.
 */
export interface LayoutElement extends LayoutNode {
  /** Its document, whose window reads an element's computed `position`. */
  readonly ownerDocument: {
    readonly defaultView: { getComputedStyle(element: LayoutNode): { readonly position: string } } | null;
  };
  /** The element's box on screen, transform included. */
  getBoundingClientRect(): Box;
  /** The element's inline style. */
  readonly style: {
    /** Reads one property by its CSS name; `''` if it is not set. */
    getPropertyValue(property: string): string;
    /** Sets one property by its CSS name; `''` removes it. */
    setProperty(property: string, value: string): void;
  };
}

/** A Layout animation of one element. Create one with {@link layout}. */
export interface Layout {
  /**
   * The element's Layout delta: where it is drawn relative to its Layout box, in px. `x` and
   * `y` move its top-left corner, `width` and `height` add to its size. Each is a full Spring,
   * at Rest at 0 once the element is drawn where its layout puts it, e.g. to drive an Effect
   * from its velocity, or to change its setting mid-flight with `setSetting`.
   */
  readonly delta: Group<LayoutKey>;
  /**
   * The viewport box measured last, by {@link Layout.snapshot} or {@link Layout.play}, without
   * the transform: a scroll since moves it, though it plays no motion.
   */
  readonly box: Box;
  /**
   * Measures the element's viewport box, without the transform this animation draws, and the
   * scroll offsets above it. Call it right before changing the DOM, then {@link Layout.play}
   * right after.
   */
  snapshot(): void;
  /**
   * Measures the element again and animates any change in its Layout box since the last
   * measurement: the element is drawn where it was, then springs to where it now is.
   *
   * Only a change in its Layout box is animated: its position and size within its scroll
   * containers. Scrolling the page, or a container it sits in, since the last measurement is
   * not a layout change and plays no motion; with a real layout change, only that is animated.
   *
   * A change that arrives while it is still moving is a Shift: its Layout delta moves by the
   * change, keeping its velocity, so the motion continues with no jump, toward the new box. An
   * edge that didn't move (by half a px or more) is not animated.
   *
   * A size that grows from zero is drawn growing from a scale of 0. A size that shrinks to
   * zero can't be drawn by any scale, so the element is drawn at its new size of zero at once;
   * its position still springs, and so does the `width` or `height` Spring of its
   * {@link Layout.delta}, for Effects.
   *
   * @returns A promise that resolves `{ finished: true }` once the element comes to Rest in its
   * new box, or `{ finished: false }` if a later change interrupts it first. It never rejects.
   */
  play(): Promise<SpringResult>;
  /**
   * Stops animating, draws the element where its layout puts it, with its own inline
   * transform back, and releases everything.
   */
  dispose(): void;
}

/** The keys of a Layout delta, in the order they are set. */
const KEYS: readonly LayoutKey[] = ['x', 'y', 'width', 'height'];

/** A change in a layout edge smaller than this, in px, is not animated. */
const MIN_CHANGE = 0.5;

/** Scroll offsets, in px: how far the page and the containers an element sits in are scrolled, summed. */
interface ScrollOffsets {
  x: number;
  y: number;
}

/** One measurement of an element: its viewport box, and the scroll offsets it was measured at. */
interface Measurement {
  box: Box;
  scrollOffsets: ScrollOffsets;
}

/** The scale that draws a box of `size` at `size + delta`; never below 0, so it never mirrors. */
const scale = (size: number, delta: number) => (size ? Math.max(0, (size + delta) / size) : 1);

/**
 * Animates changes in `element`'s layout: snapshot its layout, change the DOM, then play, and
 * it springs from its old position and size to its new ones (a Layout animation).
 *
 * It is drawn through {@link draw} from creation, with a `transform` (`translate` and `scale`,
 * about its top-left corner), only while it is drawn away from where its layout puts it: creating it changes
 * nothing visible, and writing to its {@link Layout.delta} directly (e.g. `delta.springs.x.jump`
 * to hold a dragged element under the pointer) draws it, with or without a `play()`. The
 * element's own inline `transform` is kept: applied after the animation's while it moves (about
 * the same corner), and written back as it was, with its own `transform-origin`, at Rest. It is
 * read again each time the delta leaves zero, so change it only while the delta is zero.
 *
 * A CSS animation or transition on the individual `scale`, `translate` or `rotate` properties
 * combines with the `transform` it draws (the browser applies them before `transform`). While
 * it moves `transform-origin` is `0 0`, so an animated `scale` scales its translate too.
 *
 * It measures with `getBoundingClientRect`, without its own transform but with those of its
 * ancestors: inside a transformed ancestor that is itself moving, the boxes it measures (and
 * so the motion it plays) include the ancestor's motion.
 *
 * It ignores scrolling: it animates a change in Layout box, the element's position and size
 * within its scroll containers, not in viewport box. With each measurement it sums the scroll
 * offsets of the page and of every ancestor (one that doesn't scroll adds 0), and takes their
 * change out of the change it plays. An absolutely positioned element is followed to its
 * `offsetParent`, so a container between it and the element it is placed in doesn't count; the
 * walk stops at a `position: fixed` element, which the page's scroll doesn't move. Known
 * limitations: a `position: sticky` element (or one inside it) really moves within its
 * container while stuck, so a scroll while it is stuck plays as a layout change; and an
 * ancestor with a `transform`, `filter` or `contain` becomes the containing block of an
 * absolute or fixed element inside it, which the walk doesn't account for (e.g. a `fixed`
 * element inside a transformed ancestor scrolls with the page, but is treated as fixed).
 *
 * @param element - The element to animate.
 * @param setting - How it moves: a Preset name, `{ duration, bounce }` or raw physics.
 *   Defaults to `'smooth'`. Change it later with `delta.setSetting`.
 *   An invalid one throws, as in `spring()`.
 * @param options - The Springs' options: where frames come from, Rest thresholds and Reduced
 *   motion behavior (see {@link GroupOptions}).
 * @returns The Layout animation: `snapshot()` and `play()` to animate a change, its
 *   Layout `delta` and measured `box`, and `dispose()`.
 *
 * @example
 * const item = layout(card);
 * item.snapshot();
 * list.prepend(newCard);
 * item.play();
 */
export function layout(element: LayoutElement, setting?: SpringSetting, options?: LayoutOptions): Layout {
  const delta = group({ x: 0, y: 0, width: 0, height: 0 }, setting, options);
  const { style } = element;
  const read = () => [style.getPropertyValue('transform'), style.getPropertyValue('transform-origin')];

  /**
   * Sums the scroll offsets of the element's ancestors, the page's (`<html>`) included. An
   * absolutely positioned element is placed in its `offsetParent`: the walk steps there, past
   * containers that don't move it. A `position: fixed` element doesn't move as the page
   * scrolls: the walk stops there.
   */
  const readScrollOffsets = (): ScrollOffsets => {
    const view = element.ownerDocument.defaultView;
    const offsets = { x: 0, y: 0 };
    for (let node: LayoutNode | null | undefined = element; node; ) {
      const position: string | undefined = view?.getComputedStyle(node).position;
      if (position === 'fixed') break;
      node = (position === 'absolute' && node.offsetParent) || node.parentElement;
      if (node) {
        offsets.x += node.scrollLeft;
        offsets.y += node.scrollTop;
      }
    }
    return offsets;
  };

  /** Measures the element's viewport box, without the transform it is drawn with, and the scroll offsets above it. */
  const measure = (): Measurement => {
    const [drawn] = read();
    style.setProperty('transform', 'none');
    const { left, top, width, height } = element.getBoundingClientRect();
    style.setProperty('transform', drawn);
    return { box: { left, top, width, height }, scrollOffsets: readScrollOffsets() };
  };

  let last = measure();
  // The element's own inline transform and transform-origin, written back at Rest.
  let own = read();
  const still = () => KEYS.every((key) => !delta.springs[key].value);

  /** Draws the element from now on: a new draw writes at once, not at the next frame. */
  let stop = () => {};
  // Whether the element was last drawn away from where its layout puts it, with the animation's transform.
  let away = false;
  const redraw = () => {
    stop();
    stop = draw(element, delta.springs, ({ x, y, width, height }) => {
      // On the frame the delta leaves zero the inline style is still the element's own: keep it.
      if (!away) own = read();
      away = !still();
      return away
        ? {
            transform: `translate(${x.value}px, ${y.value}px) scale(${scale(last.box.width, width.value)}, ${scale(last.box.height, height.value)}) ${own[0]}`.trim(),
            transformOrigin: '0 0',
          }
        : { transform: own[0], transformOrigin: own[1] };
    });
  };
  // Drawn from creation, so a write to the Layout delta before any play is drawn too.
  redraw();

  return {
    delta,
    get box() {
      return last.box;
    },
    snapshot() {
      last = measure();
    },
    play() {
      const was = last;
      last = measure();
      const { box, scrollOffsets } = last;
      // A scroll moves the viewport box, not the Layout box: take it out of the change.
      const change: Record<LayoutKey, number> = {
        x: was.box.left - box.left - (scrollOffsets.x - was.scrollOffsets.x),
        y: was.box.top - box.top - (scrollOffsets.y - was.scrollOffsets.y),
        width: was.box.width - box.width,
        height: was.box.height - box.height,
      };
      return deferErrors(() => {
        const targets: Partial<Record<LayoutKey, number>> = {};
        for (const key of KEYS) {
          if (Math.abs(change[key]) < MIN_CHANGE) continue;
          delta.springs[key].shift(change[key]);
          targets[key] = 0;
        }
        const result = delta.setTarget(targets);
        redraw();
        return result;
      });
    },
    dispose() {
      deferErrors(() => {
        for (const key of KEYS) delta.springs[key].jump(0);
        redraw();
        stop();
      });
    },
  };
}
