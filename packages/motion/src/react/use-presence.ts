import { useEffect, useState } from 'react';
import { animationFrameScheduler, isReducedMotion, type Group, type Spring } from '../index.js';
import { useLatest } from './internal.js';
import { useMotionContext } from './provider.js';

/**
 * The exit motion {@link usePresence} waits on: a Spring, or a Group (at Rest once every member
 * is). The exit ends once it comes to Rest where it was last sent.
 */
export type ExitMotion = Spring | Group<string>;

/**
 * Presence: whether to keep a subtree mounted. It is `true` while `open`, and stays `true`
 * after `open` turns `false`, while the exit motion runs, until every Spring in `springs`
 * (each member of a Group) is at Rest at the last Target it was sent to. Then the component
 * re-renders once, and it is `false`.
 *
 * It only waits: the Springs move as they would without it. Drive the exit motion from the
 * same `open`, e.g. `useSpring(open ? 1 : 0)`, and draw it on the subtree with `useDraw`.
 * Opening again during the exit keeps the subtree mounted, with no re-mount, and a
 * `useSpring` Retargets from where it is, keeping its velocity.
 *
 * When an exit ends:
 *
 * - An exit Retargeted midway ends at its new Target.
 * - A Catch holds the subtree on screen, and so does a drag, because a Jump stops a Spring
 *   without sending it anywhere. This works with `draggable()`, and with `gesture()` and `jump()`.
 * - `open` stays the source of truth. A Release that settles the element open while `open` is
 *   `false` unmounts it on arrival, so set `open` from the draggable's `settle` event.
 * - An element let go mid-exit with nowhere to go (no Snap points and no velocity) stays mounted
 *   where it was left, until you move it or open it.
 *
 * It renders nothing per frame: the component re-renders only when `open` changes and when
 * the exit ends. The exit is checked from the first frame after `open` turns `false`, so a
 * Spring may start its exit in any effect of that commit; an exit with nowhere to move (or an
 * instant one in Reduced motion) unmounts at that frame. Frames come from the nearest
 * `MotionProvider`'s scheduler.
 *
 * @param open - Whether the subtree should be shown.
 * @param springs - The Springs and Groups the exit waits for, read from the render that turns
 *   `open` to `false`. Usually the ones the subtree is drawn with.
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
 *
 * @example
 * // A sheet 400 px tall that can be caught and dragged, while it closes too.
 * function DragSheet({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
 *   const ref = useRef<HTMLDivElement>(null);
 *   const y = useSpring(open ? 0 : 400, 'snappy');
 *   const present = usePresence(open, [y]);
 *   useDraw(ref, { y }, ({ y }) => ({ transform: `translateY(${y.value}px)` }));
 *   useEffect(() => {
 *     if (!present) return;
 *     const drag = draggable(ref.current!, { y, snapPoints: { y: [0, 400] } });
 *     // `target` is the Snap point it was let go toward.
 *     drag.on('settle', () => setOpen(y.target === 0));
 *     return drag.dispose;
 *   }, [present, y, setOpen]);
 *   return present ? <div ref={ref} className="sheet" style={{ touchAction: 'none' }} /> : null;
 * }
 */
export function usePresence(open: boolean, springs: readonly ExitMotion[]): boolean {
  const { scheduler = animationFrameScheduler } = useMotionContext();
  const [present, setPresent] = useState(open);
  // Opening shows the subtree in this same render, and marks it present for the exit to come.
  if (open && !present) setPresent(true);
  const latest = useLatest(springs);
  const exiting = !open && present;
  useEffect(() => {
    if (!exiting) return;
    let done = false;
    // A Group's members are followed one by one: its own `rest` doesn't tell which were caught.
    const springs = latest.current.flatMap((x): Spring[] => ('springs' in x ? Object.values(x.springs) : [x]));
    // The last Target each Spring was sent to. A Jump changes `target` but not this, so a Catch or
    // a drag is not an arrival.
    const sent = new Map<Spring, number>();
    // The Springs sent somewhere that have not arrived: moving, or stopped on the way.
    const underway = new Set<Spring>();
    const check = () => {
      if (done || !springs.every((x) => x.atRest && x.target === sent.get(x))) return;
      done = true;
      setPresent(false);
    };
    const offs = springs.flatMap((x) => {
      const send = () => {
        sent.set(x, x.target);
        underway.add(x);
      };
      // Its exit may have begun in an earlier effect.
      if (!x.atRest) send();
      return [
        x.on('start', send),
        x.on('retarget', send),
        x.on('change', () => {
          // Still moving: a Shift moves the Target, with no event of its own.
          if (!x.atRest) return send();
          // At Rest and placed elsewhere. In Reduced motion this may be an instant Spring given a
          // new Target, which looks like any other Jump: it counts as sent there, so that the
          // subtree can't stay mounted forever.
          if (!underway.has(x) && isReducedMotion()) sent.set(x, x.target);
          // A Spring let go exactly where it was sent has nowhere to move, so it fires no `rest`.
          scheduler.requestFrame(check);
        }),
        x.on('rest', () => {
          if (x.target === sent.get(x)) underway.delete(x);
          check();
        }),
      ];
    });
    // A Spring with nowhere to move, or Jumped by a later effect of this commit, was sent where it
    // is once they have all run. React runs them in one task, so a microtask comes after them and
    // before any pointer event. The frame is for code that runs one synchronously, as tests do.
    let recorded = false;
    const record = () => {
      if (recorded) return;
      recorded = true;
      for (const x of springs) if (!underway.has(x)) sent.set(x, x.target);
    };
    void Promise.resolve().then(record);
    scheduler.requestFrame(() => {
      record();
      check();
    });
    return () => {
      done = true;
      for (const off of offs) off();
    };
  }, [exiting, scheduler, latest]);
  return open || present;
}
