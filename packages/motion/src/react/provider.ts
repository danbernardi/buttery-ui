import { createContext, createElement, useContext, useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { isReducedMotion, setReducedMotion, type ReducedMotionSetting, type Scheduler } from '../index.js';
import { followSystem } from '../reduced.js';

/** What a {@link MotionProvider} passes down to the hooks under it (internal). */
export interface MotionContextValue {
  scheduler?: Scheduler;
}

const MotionContext = /* @__PURE__ */ createContext<MotionContextValue>({});

/** What the hooks under the nearest {@link MotionProvider} run with (internal). */
export const useMotionContext = (): MotionContextValue => useContext(MotionContext);

// Every mounted useReducedMotion, told when a MotionProvider changes the engine setting.
const engineListeners = new Set<() => void>();

/** Sets the engine-wide Reduced motion setting and tells every useReducedMotion. */
const applyReducedMotion = (next: ReducedMotionSetting) => {
  setReducedMotion(next);
  for (const listener of engineListeners) listener();
};

/** Props of {@link MotionProvider}. */
export interface MotionProviderProps {
  /**
   * The engine-wide Reduced motion setting, passed to `setReducedMotion`: `true` or `false` to
   * force it, `'system'` to follow the OS preference, or a `MotionPreference`. It is one setting
   * for the whole app, not for this subtree: set it on one provider, at the app root.
   *
   * It is applied once the provider mounts (before paint) and again whenever it changes. Every
   * Spring, in React or not, reads it from its next Target, and every {@link useReducedMotion}
   * re-renders with it. When the provider unmounts, or the prop goes back to `undefined`, the
   * engine returns to `'system'`, its default. Leave it out to leave the engine setting alone.
   */
  reducedMotion?: ReducedMotionSetting;
  /**
   * Where the Springs created under this provider get their frames and time, such as
   * `createTestScheduler()` in component tests. Read when each Spring is created. Defaults to
   * the nearest outer provider's, or the browser's animation frame.
   */
  scheduler?: Scheduler;
  /** The subtree the scheduler applies to. */
  children?: ReactNode;
}

/**
 * Mount one at the app root to set the engine-wide Reduced motion setting from React state,
 * and, for its subtree, the scheduler motion hooks use. Optional: with no provider, hooks
 * follow the engine setting and use the browser's animation frame.
 *
 * `reducedMotion` sets the one engine-wide setting (see the prop). `scheduler` is scoped to the
 * subtree: nested providers inherit it from the outer one unless they set their own.
 *
 * @example
 * // An in-app "reduce motion" switch, at the app root.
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
  useLayoutEffect(() => {
    if (reducedMotion === undefined) return;
    applyReducedMotion(reducedMotion);
    return () => applyReducedMotion('system');
  }, [reducedMotion]);
  const value = useMemo(() => ({ scheduler: resolvedScheduler }), [resolvedScheduler]);
  return createElement(MotionContext.Provider, { value }, children);
}

/** The part of a `MediaQueryList` watched here: the package compiles without the DOM lib. */
interface ChangingQuery {
  addEventListener?(type: 'change', listener: () => void): void;
  removeEventListener?(type: 'change', listener: () => void): void;
}

/**
 * Calls `onChange` whenever a MotionProvider changes the engine setting, and whenever the OS
 * Reduced motion preference changes, where there is one to watch.
 */
const subscribe = (onChange: () => void) => {
  engineListeners.add(onChange);
  // The engine listens first, even while the setting is forced: `onChange` reads its answer.
  followSystem();
  const query = (globalThis as { matchMedia?: (query: string) => ChangingQuery }).matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  query?.addEventListener?.('change', onChange);
  return () => {
    engineListeners.delete(onChange);
    query?.removeEventListener?.('change', onChange);
  };
};

/**
 * Whether Reduced motion is in effect: the engine-wide setting (see `isReducedMotion`), as a
 * `MotionProvider` at the app root or `setReducedMotion` set it. The component re-renders when
 * a `MotionProvider` changes the setting and when the OS preference changes. Use it to swap
 * large spatial motion for a fade.
 *
 * A change made by calling `setReducedMotion` directly shows at the component's next render.
 *
 * @example
 * const reduced = useReducedMotion();
 * useDraw(ref, { open }, ({ open }) =>
 *   reduced ? { opacity: open.value } : { transform: `translateY(${(1 - open.value) * 100}%)` },
 * );
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, isReducedMotion, isReducedMotion);
}
