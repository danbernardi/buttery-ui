import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { SpringSetting } from '../index.js';
import { layout, type Layout, type LayoutElement, type LayoutOptions } from '../layout/index.js';
import { useSetting } from './internal.js';
import { useMotionContext } from './provider.js';

/**
 * Options for {@link useLayout}: the same as `layout()`'s, read when the element is first
 * measured. `scheduler` defaults to the nearest `MotionProvider`'s. Reduced motion follows the
 * engine-wide setting.
 */
export type UseLayoutOptions = LayoutOptions;

/**
 * Layout animation with no manual snapshot: measures the element after every commit of the
 * component and, when its Layout box changed since the last commit, springs it from where it
 * was to where it now is, as `layout()`'s `play()` does. Use it for an element a render moves
 * or resizes: a reordered list item, a tab indicator, a card that expands.
 *
 * - The first commit only measures: nothing moves on mount.
 * - A change that arrives mid-animation is a Shift: the motion continues with no jump, toward
 *   the new box, keeping its velocity.
 * - Scrolling is not a layout change: a scroll, then a re-render that changes no layout,
 *   plays nothing.
 * - Motion never re-renders the component; it is drawn as a `transform` outside React.
 *
 * It sees only what changed between this component's own commits: a layout change made by
 * another component's render (with this one not re-rendering) is animated at this
 * component's next commit, from where it was at its last. When the ref moves to another
 * element, that element is measured afresh, with no motion. A changed `setting` is taken
 * mid-flight with no jump. On unmount it stops and restores the element's own `transform`.
 *
 * Don't also draw a `transform` on the same element with `useDraw`: both write it, so the Layout
 * animation is overwritten. Put `useLayout` on a wrapper element and `useDraw` on the one inside.
 *
 * @param ref - The element to animate, as a ref object attached to it.
 * @param setting - How it moves: a Preset name, `{ duration, bounce }` or
 *   `{ stiffness, damping, mass }`. Defaults to `'smooth'`. An invalid one throws inside React.
 * @param options - `layout()` options (see {@link UseLayoutOptions}).
 *
 * @example
 * function Item({ label }: { label: string }) {
 *   const ref = useRef<HTMLLIElement>(null);
 *   useLayout(ref, 'snappy');
 *   return <li ref={ref}>{label}</li>;
 * }
 * // Re-ordering the list re-renders each Item: they spring to their new places.
 */
export function useLayout(
  ref: RefObject<LayoutElement | null>,
  setting?: SpringSetting,
  options: UseLayoutOptions = {},
): void {
  const { scheduler } = useMotionContext();
  // The element followed, and its Layout animation.
  const current = useRef<{ element: LayoutElement; animation: Layout } | null>(null);
  // Before the effect below plays: a changed setting applies to the motion it starts.
  useSetting(setting, () => current.current?.animation.delta);
  useLayoutEffect(() => {
    const element = ref.current;
    const last = current.current;
    if (last && last.element === element) {
      void last.animation.play();
      return;
    }
    last?.animation.dispose();
    current.current = element ? { element, animation: layout(element, setting, { scheduler, ...options }) } : null;
  });
  useLayoutEffect(
    () => () => {
      current.current?.animation.dispose();
      current.current = null;
    },
    [],
  );
}
