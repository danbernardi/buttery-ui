import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Spring, SpringOptions, SpringSetting } from '../index.js';
import { deferErrors } from '../listeners.js';
import { useMotionContext } from './provider.js';

/** A ref that always holds the value of the last commit (internal). */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** How many commits mount an instance of {@link useOwned}, and whether it was released. */
interface Life {
  mounted: number;
  released: boolean;
}

const lives = /* @__PURE__ */ new WeakMap<object, Life>();

/**
 * Releases `instance` a microtask from now, unless a commit mounts it by then (internal).
 * Waiting a microtask lets the unmount-and-mount-again of React's Strict Mode keep the same
 * instance.
 */
const releaseUnlessMounted = <T extends object>(instance: T, release: (instance: T) => void) =>
  void Promise.resolve().then(() => {
    const life = lives.get(instance)!;
    if (life.mounted || life.released) return;
    life.released = true;
    release(instance);
  });

/** Tracks an instance made in render, to be released unless a commit mounts it (internal). */
const track = <T extends object>(instance: T, release: (instance: T) => void): T => {
  lives.set(instance, { mounted: 0, released: false });
  releaseUnlessMounted(instance, release);
  return instance;
};

/** The life of an instance, tracked from now if it is not yet (internal). */
const lifeOf = (instance: object): Life => {
  let life = lives.get(instance);
  if (!life) lives.set(instance, (life = { mounted: 0, released: false }));
  return life;
};

/**
 * The instance `create` makes on first render, kept for the life of the component and handed
 * to `release` once it unmounts (internal).
 *
 * Only an instance a commit mounts is kept: one made by a render React throws away (the second
 * call of Strict Mode, a render that never commits, a server render) is released too, so an
 * instance that subscribes on creation never leaks. Should a released instance be mounted
 * (a subtree hidden and shown by `<Activity>`, or a commit later than the release), a new one
 * is made.
 */
export function useOwned<T extends object>(create: () => T, release: (instance: T) => void): T {
  const latest = useLatest({ create, release });
  const [instance, setInstance] = useState(() => track(create(), release));
  // The life of the instance last committed.
  const committed = useRef<Life>(null);
  // A layout effect: it runs in the commit itself, before the release a render scheduled.
  useLayoutEffect(() => {
    // One made by the effect below is tracked from its first commit.
    const life = (committed.current = lifeOf(instance));
    if (life.released) return;
    const { release } = latest.current;
    life.mounted++;
    return () => {
      life.mounted--;
      releaseUnlessMounted(instance, release);
    };
  }, [instance, latest]);
  useEffect(() => {
    // Only when a released instance is mounted: it can't be revived, so a new one is made.
    if (committed.current!.released) setInstance(latest.current.create());
  }, [instance, latest]);
  return instance;
}

/** Spring options with the nearest provider's scheduler (internal). */
export function useSpringOptions(options: SpringOptions): SpringOptions {
  const { scheduler } = useMotionContext();
  return { scheduler, ...options };
}

/** A key equal for equal settings, so a setting written inline is not a change every render (internal). */
const settingKey = (setting: SpringSetting | undefined): string | undefined =>
  typeof setting === 'object' ? JSON.stringify(setting) : setting;

/** What takes a setting mid-flight: a Spring, a Group (internal). */
interface Settable {
  setSetting(setting: SpringSetting): void;
}

/**
 * Gives what `target()` returns the latest `setting` (`'smooth'` when left out) whenever it
 * changes, mid-flight, after the commit (internal). An equal setting written as a new object is
 * no change.
 */
export function useSetting(setting: SpringSetting | undefined, target: () => Settable | undefined): void {
  const latest = useLatest({ setting, target });
  const key = settingKey(setting);
  useLayoutEffect(() => {
    latest.current.target()?.setSetting(latest.current.setting ?? 'smooth');
  }, [key, latest]);
}

/**
 * A Spring or Group made on first render and kept for the life of the component (see
 * {@link useOwned}), that takes a changed `setting` mid-flight and, once unmounted, stops each of
 * its `members` where it is (internal).
 */
export function useOwnedMotion<T extends Settable>(
  create: () => T,
  members: (owned: T) => Spring[],
  setting: SpringSetting | undefined,
): T {
  const owned = useOwned(create, (stopped) => {
    deferErrors(() => {
      for (const member of members(stopped)) member.jump(member.value);
    });
  });
  useSetting(setting, () => owned);
  return owned;
}
