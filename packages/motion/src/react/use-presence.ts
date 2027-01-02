import { useEffect, useState } from 'react';
import { animationFrameScheduler, type Group, type Spring } from '../index.js';
import { onUntold } from '../spring.js';
import { useLatest } from './internal.js';
import { useMotionContext } from './provider.js';

/**
 * The exit motion {@link usePresence} waits on: a Spring, or a Group (at Rest once every member
 * is). The exit ends once it comes to Rest where it was last sent.
 */
export type ExitMotion = Spring | Group<string>;

/** One Spring of an exit, and how far its exit is. */
interface Exit {
  x: Spring;
  sent: number;
  state: 'unknown' | 'underway' | 'held' | 'arrived';
}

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
 * - A Jump to the Target is no arrival either. To cut an exit short, call `setTarget()` there
 *   after the Jump.
 * - An element released mid-exit with nowhere to go (no Snap points and no velocity) stays mounted
 *   where it was left, until you move it or open it.
 * - An exit that starts while the pointer holds a drag perfectly still isn't held: it runs, and
 *   unmounts the subtree on arrival unless the pointer moves first.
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
 *     // `target` is the Snap point it was released toward.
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
    const followed = latest.current
      .flatMap((x): Spring[] => ('springs' in x ? Object.values(x.springs) : [x]))
      // `sent`: the last Target it was sent to, NaN until known. A Jump changes `target` but not
      // this, so a Catch or a drag is not an arrival, wherever it leaves the Spring.
      // `state`: on its way there, arrived, or held on the way by a Jump; unknown until the exit
      // had its chance to start, unless it has begun in an earlier effect.
      .map((x): Exit => (x.atRest ? { x, sent: NaN, state: 'unknown' } : { x, sent: x.target, state: 'underway' }));
    const check = () => {
      if (done || !followed.every((exit) => exit.state === 'arrived')) return;
      done = true;
      setPresent(false);
    };
    const offs = followed.flatMap((exit) => {
      const { x } = exit;
      const send = () => {
        exit.sent = x.target;
        exit.state = 'underway';
      };
      return [
        x.on('start', send),
        x.on('retarget', send),
        x.on('rest', () => {
          // Not if a Jump stopped it, nor if another `rest` listener sent it on.
          if (exit.state === 'underway' && x.atRest) exit.state = 'arrived';
          check();
        }),
        onUntold(x, {
          jump: () => {
            if (exit.state !== 'unknown') exit.state = 'held';
          },
          shift: (delta) => (exit.sent += delta),
          end: (target) => {
            if (target !== undefined) exit.sent = target;
            // A Coast with no velocity, as a Release may start, arrives only where it was sent before.
            if (x.target === exit.sent) exit.state = 'arrived';
            scheduler.requestFrame(check);
          },
        }),
      ];
    });
    // A Spring with nowhere to move, or Jumped by a later effect of this commit, was sent where it
    // is once they have all run. React runs them in one task, so a microtask comes after them and
    // before any pointer event. The frame is for code that runs one synchronously, as tests do.
    const record = () => {
      for (const exit of followed) {
        if (exit.state === 'unknown') {
          exit.sent = exit.x.target;
          exit.state = 'arrived';
        }
      }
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
