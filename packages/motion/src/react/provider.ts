import { createContext, createElement, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { isReducedMotion, type ReducedMotionSetting, type Scheduler } from '../index.js';

/** What a {@link MotionProvider} passes down to the hooks under it (internal). */
export interface MotionContextValue {
  scheduler?: Scheduler;
  reducedMotion?: ReducedMotionSetting;
}

const MotionContext = /* @__PURE__ */ createContext<MotionContextValue>({});

/** What the hooks under the nearest {@link MotionProvider} run with (internal). */
export const useMotionContext = (): MotionContextValue => useContext(MotionContext);

/** Props of {@link MotionProvider}. */
export interface MotionProviderProps {
  /**
   * Reduced motion for this subtree, overriding the engine setting (see `setReducedMotion`):
   * `true` or `false` to force it, `'system'` to follow the OS preference, or a
   * `MotionPreference`. Every hook under the provider reads it: Springs from their next
   * Target, {@link useReducedMotion} at once. Defaults to the nearest outer provider's, or the
   * engine setting.
   */
  reducedMotion?: ReducedMotionSetting;
  /**
   * Where the Springs created under this provider get their frames and time, such as
   * `createTestScheduler()` in component tests. Read when each Spring is created. Defaults to
   * the nearest outer provider's, or the browser's animation frame.
   */
  scheduler?: Scheduler;
  /** The subtree the settings apply to. */
  children?: ReactNode;
}

/**
 * Sets Reduced motion and the scheduler for every motion hook in its subtree. Optional: with
 * no provider, hooks follow the engine setting and use the browser's animation frame. Nested
 * providers inherit what they don't set from the outer one.
 *
 * @example
 * // An in-app "reduce motion" switch, for one part of the page.
 * <MotionProvider reducedMotion={settings.reduceMotion}>
 *   <App />
 * </MotionProvider>
 *
 * @example
 * // Deterministic component tests: frames run only when the test advances them.
 * const scheduler = createTestScheduler();
 * render(<MotionProvider scheduler={scheduler}><Sheet open /></MotionProvider>);
 * act(() => scheduler.advance(1000));
 */
export function MotionProvider({ reducedMotion, scheduler, children }: MotionProviderProps): ReactNode {
  const outer = useMotionContext();
  const resolvedScheduler = scheduler ?? outer.scheduler;
  const resolvedReducedMotion = reducedMotion ?? outer.reducedMotion;
  const value = useMemo(
    () => ({ scheduler: resolvedScheduler, reducedMotion: resolvedReducedMotion }),
    [resolvedScheduler, resolvedReducedMotion],
  );
  return createElement(MotionContext.Provider, { value }, children);
}

/** The part of a `MediaQueryList` watched here: the package compiles without the DOM lib. */
interface ChangingQuery {
  addEventListener?(type: 'change', listener: () => void): void;
  removeEventListener?(type: 'change', listener: () => void): void;
}

/** Calls `onChange` whenever the OS Reduced motion preference changes, where there is one to watch. */
const subscribeToSystem = (onChange: () => void) => {
  const query = (globalThis as { matchMedia?: (query: string) => ChangingQuery }).matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
};

/**
 * Whether Reduced motion is in effect for this component: the nearest {@link MotionProvider}'s
 * `reducedMotion`, or else the engine setting (see `isReducedMotion`). The component re-renders
 * when the OS preference changes. Use it to swap large spatial motion for a fade.
 *
 * A change made with `setReducedMotion` shows at the component's next render.
 *
 * @example
 * const reduced = useReducedMotion();
 * useDraw(ref, { open }, ({ open }) =>
 *   reduced ? { opacity: open.value } : { transform: `translateY(${(1 - open.value) * 100}%)` },
 * );
 */
export function useReducedMotion(): boolean {
  const { reducedMotion } = useMotionContext();
  const read = () => isReducedMotion(reducedMotion);
  return useSyncExternalStore(subscribeToSystem, read, read);
}
