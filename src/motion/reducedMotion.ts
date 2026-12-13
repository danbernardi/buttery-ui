import { useContext, useSyncExternalStore } from 'react';
import type { SpringConfig } from './spring';
import { springs } from './tokens';
import { ReducedMotionContext } from './context';

/**
 * "Cold butter mode". With prefers-reduced-motion every spring resolves to
 * springs.fridge: no overshoot, no stretch, but state changes still read.
 */
const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(cb: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mql = window.matchMedia(QUERY);
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}

const getSnapshot = () => typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches;

export function useReducedMotion(): boolean {
  const setting = useContext(ReducedMotionContext);
  const prefers = useSyncExternalStore(subscribe, getSnapshot, () => false);
  return setting === 'always' || (setting === 'user' && prefers);
}

/** Returns the config to actually use, honoring reduced motion. */
export function useResolvedSpring(config: SpringConfig): SpringConfig {
  return useReducedMotion() ? springs.fridge : config;
}
