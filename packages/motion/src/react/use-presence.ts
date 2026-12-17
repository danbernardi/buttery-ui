import { useEffect, useState } from 'react';
import { animationFrameScheduler, type Group, type Spring } from '../index.js';
import { useLatest } from './internal.js';
import { useMotionContext } from './provider.js';

/** What {@link usePresence} waits on: Springs, and Groups, whose every member it waits on. */
export type PresenceSpring = Spring | Group<string>;

/** A Spring is at Rest once it sits at its Target with no velocity. */
const atRest = (x: Spring) => x.velocity === 0 && x.value === x.target;

/**
 * Presence: whether to keep a subtree mounted. It is `true` while `open`, and stays `true`
 * after `open` turns `false`, while the exit motion runs, until every Spring in `springs`
 * (each member of a Group) is at Rest. Then the component re-renders once, and it is `false`.
 *
 * It only waits: the Springs move as they would without it. Drive the exit motion from the
 * same `open`, e.g. `useSpring(open ? 1 : 0)`, and draw it on the subtree with `useDraw`.
 * Opening again during the exit keeps the subtree mounted, with no re-mount, and a
 * `useSpring` Retargets from where it is, keeping its velocity.
 *
 * It renders nothing per frame: the component re-renders only when `open` changes and when
 * the exit ends. The exit is checked from the first frame after `open` turns `false`, so a
 * Spring may start its exit in any effect of that commit; an exit with nowhere to move (or a
 * Jump in Reduced motion) unmounts at that frame. Frames come from the nearest
 * `MotionProvider`'s scheduler.
 *
 * @param open - Whether the subtree should be shown.
 * @param springs - The Springs and Groups whose Rest ends the exit, read from the latest
 *   render. Usually the ones the subtree is drawn with.
 * @returns Whether to render the subtree: `true` while open or exiting.
 *
 * @example
 * function Sheet({ open }: { open: boolean }) {
 *   const ref = useRef<HTMLDivElement>(null);
 *   const y = useSpring(open ? 0 : 100, 'snappy');
 *   const present = usePresence(open, [y]);
 *   useDraw(ref, { y }, ({ y }) => ({ transform: `translateY(${y.value}%)` }));
 *   return present ? <div ref={ref} className="sheet" /> : null;
 * }
 */
export function usePresence(open: boolean, springs: readonly PresenceSpring[]): boolean {
  const { scheduler = animationFrameScheduler } = useMotionContext();
  const [present, setPresent] = useState(open);
  // Opening shows the subtree in this same render, and marks it present for the exit to come.
  if (open && !present) setPresent(true);
  const latest = useLatest(springs);
  const exiting = !open && present;
  useEffect(() => {
    if (!exiting) return;
    let done = false;
    const members = latest.current.flatMap((x) => ('springs' in x ? Object.values<Spring>(x.springs) : [x]));
    const check = () => {
      if (done || !members.every(atRest)) return;
      done = true;
      setPresent(false);
    };
    const offs = members.map((x) => x.on('rest', check));
    // First checked at the next frame, once every effect of this commit has set its Spring moving.
    scheduler.requestFrame(check);
    return () => {
      done = true;
      for (const off of offs) off();
    };
  }, [exiting, scheduler, latest]);
  return open || present;
}
