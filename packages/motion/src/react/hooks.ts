import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import {
  derive,
  draw,
  group,
  spring,
  type Derived,
  type Drawable,
  type Group,
  type Samples,
  type Sources,
  type Spring,
  type SpringOptions,
  type SpringSetting,
  type Style,
} from '../index.js';
import { useLatest, useOwned, useOwnedMotion, useSpringOptions } from './internal.js';

/**
 * Options for {@link useSpring} and {@link useGroup}: the same as `spring()`'s, read once, when
 * the Spring is created. `scheduler` defaults to the nearest `MotionProvider`'s. Reduced
 * motion follows the engine-wide setting (set once, at the app root).
 */
export type UseSpringOptions = SpringOptions;

/**
 * A Spring that lives as long as the component: the same instance on every render, stopped
 * on unmount. It starts at Rest at `target`; when a render passes a different `target`, it
 * Retargets from where it is, keeping its velocity. When a render passes a different
 * `setting`, it takes it mid-flight with no jump (an equal setting written as a new object is
 * no change).
 *
 * Its motion never re-renders the component: draw it with {@link useDraw}. It can also be
 * driven directly (`setTarget`, `jump`, `coast`); a render then only moves it when `target`
 * itself changes.
 *
 * Invalid input throws, as in `spring()`, and here it throws inside React: a `target` of `NaN` or
 * an invalid `setting` unmounts the tree up to the nearest error boundary.
 *
 * @param target - Where it rests: its first value, then its Target whenever this changes.
 * @param setting - How it moves: a Preset name, `{ duration, bounce }` or
 *   `{ stiffness, damping, mass }`. Defaults to `'smooth'`.
 * @param options - `spring()` options, read on first render (see {@link UseSpringOptions}).
 * @returns The Spring.
 *
 * @example
 * function Drawer({ open }: { open: boolean }) {
 *   const ref = useRef<HTMLDivElement>(null);
 *   const x = useSpring(open ? 0 : -320, 'snappy');
 *   useDraw(ref, { x }, ({ x }) => ({ transform: `translateX(${x.value}px)` }));
 *   return <nav ref={ref} />;
 * }
 */
export function useSpring(target: number, setting?: SpringSetting, options: UseSpringOptions = {}): Spring {
  const springOptions = useSpringOptions(options);
  const x = useOwnedMotion(() => spring(target, setting, springOptions), (x) => [x], setting);
  useEffect(() => {
    if (x.target !== target) x.setTarget(target);
  }, [x, target]);
  return x;
}

/**
 * A Group that lives as long as the component: the same instance on every render, its
 * members stopped on unmount. It starts at Rest at `targets`; when a render passes a different
 * value for a member, that member Retargets from where it is, keeping its velocity, and the
 * others carry on undisturbed. A different `setting` is taken mid-flight with no jump.
 *
 * Its members can also be driven directly (`setTarget`, `jump`, `coast`, a drag): a member
 * moved directly keeps its position, or its motion, until its own value in `targets` changes.
 *
 * The keys are read on first render: keep the same keys for the component's life.
 *
 * Invalid input throws, as in `group()`, and here it throws inside React: a member's target of
 * `NaN` or an invalid `setting` unmounts the tree up to the nearest error boundary.
 *
 * @param targets - Each member's Target, by name, such as `{ x, y, scale }`.
 * @param setting - How every member moves. Defaults to `'smooth'`.
 * @param options - `group()` options, read on first render (see {@link UseSpringOptions}).
 * @returns The Group. Draw it with {@link useDraw}, e.g. `useDraw(ref, box.springs, fn)`.
 *
 * @example
 * const box = useGroup({ x: selected ? 200 : 0, scale: selected ? 1.2 : 1 }, 'bouncy');
 * useDraw(ref, box.springs, ({ x, scale }) => ({
 *   transform: `translateX(${x.value}px) scale(${scale.value})`,
 * }));
 */
export function useGroup<K extends string>(
  targets: Record<K, number>,
  setting?: SpringSetting,
  options: UseSpringOptions = {},
): Group<K> {
  const springOptions = useSpringOptions(options);
  const box = useOwnedMotion(
    () => group(targets, setting, springOptions),
    (box) => Object.values<Spring>(box.springs),
    setting,
  );
  const latest = useLatest(targets);
  // The prop last applied for each member: a copy, since the caller may change its own object.
  const applied = useRef({ ...targets });
  const targetsKey = JSON.stringify(targets);
  useEffect(() => {
    const next = latest.current;
    const changed: Partial<Record<K, number>> = {};
    let any = false;
    for (const name in box.springs) {
      // A new prop equal to the live Target is no Interruption.
      if (next[name] !== applied.current[name] && next[name] !== box.springs[name].target) {
        changed[name] = next[name];
        any = true;
      }
    }
    applied.current = { ...next };
    if (any) box.setTarget(changed);
  }, [box, targetsKey, latest]);
  return box;
}

/**
 * A Derived value that lives as long as the component: the same instance on every render,
 * disposed on unmount. `fn` is read from the latest render each time the value is computed,
 * which happens only in frames where a source moved; it should depend only on its samples.
 * When only a prop or state that `fn` uses changes, the value stays as it was until a source
 * moves. Use that prop in {@link useDraw}'s `fn` instead, which runs after every commit.
 *
 * The sources are read on first render: pass the same Springs and Derived values for the
 * component's life (a Spring from {@link useSpring} or {@link useGroup} always is).
 *
 * @param sources - The sources to derive from, by name, such as `{ x, y }` or `box.springs`.
 * @param fn - Returns the value from each source's value and velocity, under the same names.
 * @returns The Derived value, drawable with {@link useDraw} like a Spring.
 *
 * @example
 * const x = useSpring(open ? 300 : 0);
 * const fade = useDerive({ x }, ({ x }) => 1 - x.value / 300);
 * useDraw(ref, { fade }, ({ fade }) => ({ opacity: fade.value }));
 */
export function useDerive<S extends Sources<S>>(sources: S, fn: (samples: Samples<S>) => number): Derived {
  const latestFn = useLatest(fn);
  return useOwned(
    () => derive(sources, (samples) => latestFn.current(samples)),
    (stopped) => stopped.dispose(),
  );
}

/**
 * Draws an element from its sources, as `draw()` does: `fn` turns their values and velocities
 * into styles, written at most once per frame in which a source moved, outside React's render
 * cycle, so motion causes no re-render. It also draws after every commit of the component,
 * so `fn` can use props and state, and a property `fn` no longer returns is removed. It stops
 * on unmount.
 *
 * Don't draw a `transform` on an element that has `useLayout`: both write it, so the Layout
 * animation is overwritten. Give `useLayout` a wrapper element.
 *
 * It doesn't run on a server, so server-rendered HTML has none of these styles until hydration.
 * Set the starting ones in the element's `style` prop.
 *
 * @param ref - The element to write to, as a ref object attached to it.
 * @param sources - The Springs and Derived values to draw from, by name.
 * @param fn - Returns the element's styles from each source's value and velocity.
 *
 * @example
 * const ref = useRef<HTMLDivElement>(null);
 * const x = useSpring(open ? 0 : -320, 'snappy');
 * useDraw(ref, { x }, ({ x }) => ({ transform: `translateX(${x.value}px)` }));
 * return <nav ref={ref} />;
 */
export function useDraw<S extends Sources<S>>(
  ref: RefObject<Drawable | null>,
  sources: S,
  fn: (samples: Samples<S>) => Style,
): void {
  // The element drawn last, and the properties last written to it.
  const written = useRef<{ element?: Drawable; names: string[] }>({ names: [] });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Each commit starts a new draw, which knows nothing of the last one: its first write also
    // removes what the last draw wrote to this element and `fn` no longer returns.
    let stale = written.current.element === element ? written.current.names : [];
    return draw(element, sources, (samples) => {
      const style = fn(samples);
      const names = Object.keys(style).filter((name) => style[name] !== undefined);
      const removed: Style = {};
      for (const name of stale) if (!names.includes(name)) removed[name] = '';
      stale = [];
      written.current = { element, names };
      return { ...style, ...removed };
    });
  });
}
