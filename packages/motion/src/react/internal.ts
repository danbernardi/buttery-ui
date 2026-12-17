import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { isReducedMotion, type MotionPreference, type SpringOptions, type SpringSetting } from '../index.js';
import { useMotionContext } from './provider.js';

/** A ref that always holds the value of the last commit (internal). */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * The instance `create` makes on first render, kept for the life of the component and handed
 * to `release` once it unmounts (internal).
 *
 * Release waits a microtask, so the unmount-and-mount-again of React's Strict Mode keeps the
 * same instance. Should a released instance be mounted again (a subtree hidden and shown by
 * `<Activity>`), a new one is made.
 */
export function useOwned<T>(create: () => T, release: (instance: T) => void): T {
  const latest = useLatest({ create, release });
  const [instance, setInstance] = useState(create);
  // How many times the current instance is mounted, and whether it has been released.
  const life = useRef({ mounted: 0, released: false });
  useEffect(() => {
    const state = life.current;
    if (state.released) {
      life.current = { mounted: 0, released: false };
      // Only when a released instance is shown again: it can't be revived, so a new one is made.
      setInstance(latest.current.create());
      return;
    }
    const { release } = latest.current;
    state.mounted++;
    return () => {
      state.mounted--;
      void Promise.resolve().then(() => {
        if (state.mounted || state.released) return;
        state.released = true;
        release(instance);
      });
    };
  }, [instance, latest]);
  return instance;
}

/**
 * Spring options with the nearest provider's scheduler, and a live Reduced motion preference
 * that reads the provider's setting as of the last commit (internal).
 */
export function useSpringOptions(options: SpringOptions): SpringOptions {
  const { scheduler, reducedMotion } = useMotionContext();
  const setting = useLatest(reducedMotion);
  const [preference] = useState<MotionPreference>(() => ({
    get matches() {
      return isReducedMotion(setting.current);
    },
  }));
  return { scheduler, reducedMotionSetting: preference, ...options };
}

/** A key equal for equal settings, so a setting written inline is not a change every render (internal). */
export const settingKey = (setting: SpringSetting | undefined): string | undefined =>
  typeof setting === 'object' ? JSON.stringify(setting) : setting;
