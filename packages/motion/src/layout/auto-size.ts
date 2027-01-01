import { spring, type Spring, type SpringOptions, type SpringResult } from '../spring.js';
import { deferErrors } from '../listeners.js';
import type { SpringSetting } from '../settings.js';

/** Which of an element's sizes {@link autoSize} follows. */
export type AutoSizeAxis = 'height' | 'width' | 'both';

/** Options for {@link autoSize}, on top of the Springs' own options. */
export interface AutoSizeOptions<A extends AutoSizeAxis = 'height'> extends SpringOptions {
  /** Which sizes to follow: `'height'`, `'width'` or `'both'`. Defaults to `'height'`. */
  axis?: A;
  /** Whether to start expanded, at the element's size, or collapsed, at zero. Defaults to `true`. */
  expanded?: boolean;
}

/**
 * The Springs an {@link autoSize} follows the element's size with, in px: `height`, `width`, or
 * both, as its `axis` option says.
 */
export type AutoSizeSprings<A extends AutoSizeAxis = 'height'> = (A extends 'width'
  ? unknown
  : {
      /** The Spring that follows the element's height, in px. */
      readonly height: Spring;
    }) &
  (A extends 'height'
    ? unknown
    : {
        /** The Spring that follows the element's width, in px. */
        readonly width: Spring;
      });

/** Springs that follow an element's measured size, returned by {@link autoSize}. */
export type AutoSize<A extends AutoSizeAxis = 'height'> = AutoSizeSprings<A> & {
  /** Whether it is expanded, following the element's size, rather than collapsed to zero. */
  readonly expanded: boolean;
  /**
   * Springs to the element's current size and follows it from then on. A moving Spring
   * continues from its current position and velocity (a Retarget), so it can reverse a
   * collapse mid-flight with no jump.
   *
   * @returns A promise that resolves `{ finished: true }` once every Spring comes to Rest at
   * the element's size, or `{ finished: false }` if anything interrupts one first, including
   * the element resizing on the way. It never rejects.
   */
  expand(): Promise<SpringResult>;
  /**
   * Springs to zero and stays there, however the element resizes, until {@link expand}.
   * A moving Spring continues from its current position and velocity.
   *
   * @returns A promise that resolves `{ finished: true }` once every Spring comes to Rest at
   * zero, or `{ finished: false }` if anything interrupts one first. It never rejects.
   */
  collapse(): Promise<SpringResult>;
  /** Stops observing the element. The Springs stay where they are, still usable. */
  dispose(): void;
};

/**
 * An element {@link autoSize} can measure, such as an `HTMLElement`. The package needs no DOM
 * types, so this is the only part of an element it reads.
 */
export interface AutoSizeElement {
  /** The element's layout height in px: its border box, unaffected by transforms. */
  readonly offsetHeight: number;
  /** The element's layout width in px: its border box, unaffected by transforms. */
  readonly offsetWidth: number;
}

/** The part of the DOM's `ResizeObserver` that autoSize uses. */
interface Observer {
  observe(element: AutoSizeElement): void;
  disconnect(): void;
}

/** The element's layout size along `dimension`, in px: its border box, unaffected by transforms. */
const measure = (element: AutoSizeElement, dimension: keyof AutoSizeSprings<'both'>) =>
  dimension === 'height' ? element.offsetHeight : element.offsetWidth;

/**
 * Springs whose Target is `element`'s measured size, so a container can animate to the size of
 * its content (an accordion panel, a dropzone). Whenever the element resizes, while at Rest or
 * mid-flight, its Springs get the new size as their Target and continue from where they are,
 * with no jump. They start at Rest at the element's size (or at zero, if collapsed).
 *
 * Measure an element whose size doesn't depend on the animated one, such as an inner wrapper
 * that keeps its natural size inside an outer element with `overflow: hidden`, and draw the
 * Springs onto the outer one.
 *
 * Draw `Math.max(0, height.value)`: a setting with some bounce, such as the default, carries a
 * collapse past 0 for a moment. CSS ignores a negative size, so the element would stick at the
 * last size drawn.
 *
 * Collapsed content is only clipped: it can still be reached with Tab. Make it `inert` while
 * collapsed.
 *
 * An invalid setting or Rest threshold throws, as in `spring()`.
 *
 * Call it only in a browser: it observes the element with a `ResizeObserver`.
 *
 * @param element - The element to measure and follow.
 * @param setting - How the Springs move: a Preset name, `{ duration, bounce }` or raw physics.
 *   Defaults to `'smooth'`.
 * @param options - The axis to follow, whether to start expanded, and the Springs' options
 *   (scheduler, rest thresholds, Reduced motion behavior).
 * @returns The Springs, as `height`, `width` or both, with `expand`, `collapse` and `dispose`.
 *
 * @example
 * const size = autoSize(panel.firstElementChild as HTMLElement, 'snappy');
 * draw(panel, { height: size.height }, ({ height }) => ({ height: `${Math.max(0, height.value)}px` }));
 * button.onclick = () => {
 *   if (size.expanded) size.collapse();
 *   else size.expand();
 *   panel.inert = !size.expanded;
 * };
 */
export function autoSize<A extends AutoSizeAxis = 'height'>(
  element: AutoSizeElement,
  setting?: SpringSetting,
  { axis = 'height' as A, expanded = true, ...options }: AutoSizeOptions<A> = {},
): AutoSize<A> {
  const dimensions: (keyof AutoSizeSprings<'both'>)[] = axis === 'both' ? ['height', 'width'] : [axis as keyof AutoSizeSprings<'both'>];
  const springs: Partial<Record<keyof AutoSizeSprings<'both'>, Spring>> = {};
  for (const dimension of dimensions) {
    springs[dimension] = spring(expanded ? measure(element, dimension) : 0, setting, options);
  }

  /** Expands or collapses, resolving once every Spring finishes its move. */
  const toggle = (expand: boolean): Promise<SpringResult> => {
    expanded = expand;
    const moves = deferErrors(() =>
      dimensions.map((dimension) => springs[dimension]!.setTarget(expand ? measure(element, dimension) : 0)),
    );
    return Promise.all(moves).then((results) => ({ finished: results.every((result) => result.finished) }));
  };

  // The content resized: an expanded Spring Retargets to its new size.
  // The package compiles without the DOM lib; autoSize runs only in a browser, which has it.
  const { ResizeObserver } = globalThis as unknown as { ResizeObserver: new (callback: () => void) => Observer };
  const observer = new ResizeObserver(() => {
    if (!expanded) return;
    deferErrors(() => {
      for (const dimension of dimensions) {
        const size = measure(element, dimension);
        if (size !== springs[dimension]!.target) springs[dimension]!.setTarget(size);
      }
    });
  });
  observer.observe(element);

  return {
    ...springs,
    get expanded() {
      return expanded;
    },
    expand: () => toggle(true),
    collapse: () => toggle(false),
    dispose: () => observer.disconnect(),
  } as AutoSize<A>;
}
