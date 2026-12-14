import { onFrame } from '../draw.js';
import { group, type Group, type GroupOptions } from '../group.js';
import type { SpringSetting } from '../settings.js';
import type { SpringResult } from '../spring.js';

/** Options for {@link layout}: the same as for {@link group}, given to every offset Spring. */
export type LayoutOptions = GroupOptions;

/** An element's measured layout box, in px, in viewport coordinates and without its transform. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The keys of a Layout animation's offset Springs. */
export type LayoutKey = 'x' | 'y' | 'width' | 'height';

/**
 * What {@link layout} needs of an element, such as an `HTMLElement`: its box, and an inline style
 * it writes its transform to. The core needs no DOM types.
 */
export interface LayoutElement {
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
   * Where the element is drawn relative to its layout box, in px: `x` and `y` move its top-left
   * corner, `width` and `height` add to its size. Each is a full Spring, at Rest at 0 once the
   * element is drawn where its layout puts it, e.g. to drive an Effect from its velocity.
   */
  readonly offset: Group<LayoutKey>;
  /** The layout box measured last, by {@link Layout.snapshot} or {@link Layout.play}, without the transform. */
  readonly box: Box;
  /**
   * Measures the element's layout box, without the transform this animation draws. Call it
   * right before changing the DOM, then {@link Layout.play} right after.
   */
  snapshot(): void;
  /**
   * Measures the element's layout box again and animates any change since the last
   * measurement: the element is drawn where it was, then springs to its new box.
   *
   * A change that arrives while it is still moving is a Shift: its offset moves by the change,
   * keeping its velocity, so the motion continues with no jump, toward the new box. An edge
   * that didn't move (by half a px or more) is not animated.
   *
   * @returns A promise that resolves `{ finished: true }` once the element comes to Rest in its
   * new box, or `{ finished: false }` if a later change interrupts it first. It never rejects.
   */
  play(): Promise<SpringResult>;
  /** Stops animating, draws the element where its layout puts it, and releases everything. */
  dispose(): void;
}

/** A change in a layout edge smaller than this, in px, is not animated. */
const MIN_CHANGE = 0.5;

/**
 * Animates changes in `element`'s layout: snapshot its layout, change the DOM, then play, and
 * it springs from its old position and size to its new ones (a Layout animation). It is drawn
 * with a `transform` (and `transform-origin`), only while it is away from its layout box.
 *
 * @param element - The element to animate.
 * @param setting - How it moves: a Preset name, `{ duration, bounce }` or raw physics.
 * Defaults to `'smooth'`.
 *
 * @example
 * const item = layout(card);
 * item.snapshot();
 * list.prepend(newCard);
 * item.play();
 */
export function layout(element: LayoutElement, setting?: SpringSetting, options?: LayoutOptions): Layout {
  const offset = group({ x: 0, y: 0, width: 0, height: 0 }, setting, options);
  const { style } = element;

  const measure = (): Box => {
    const drawn = style.getPropertyValue('transform');
    style.setProperty('transform', 'none');
    const { left, top, width, height } = element.getBoundingClientRect();
    style.setProperty('transform', drawn);
    return { left, top, width, height };
  };

  let box = measure();

  const paint = () => {
    const { x, y, width, height } = offset.value;
    const still = !x && !y && !width && !height;
    const sx = box.width ? (box.width + width) / box.width : 1;
    const sy = box.height ? (box.height + height) / box.height : 1;
    style.setProperty('transform', still ? '' : `translate(${x}px, ${y}px) scale(${sx}, ${sy})`);
    style.setProperty('transform-origin', still ? '' : '0 0');
  };

  const stop = onFrame(offset.springs, paint);

  return {
    offset,
    get box() {
      return box;
    },
    snapshot() {
      box = measure();
    },
    play() {
      const was = box;
      box = measure();
      const change: Record<LayoutKey, number> = {
        x: was.left - box.left,
        y: was.top - box.top,
        width: was.width - box.width,
        height: was.height - box.height,
      };
      const targets: Partial<Record<LayoutKey, number>> = {};
      for (const key of Object.keys(change) as LayoutKey[]) {
        if (Math.abs(change[key]) < MIN_CHANGE) continue;
        offset.springs[key].shift(change[key]);
        targets[key] = 0;
      }
      const result = offset.setTarget(targets);
      paint();
      return result;
    },
    dispose() {
      stop();
      for (const key of Object.keys(offset.springs) as LayoutKey[]) offset.springs[key].jump(0);
      paint();
    },
  };
}
