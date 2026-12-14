import { useEffect, useRef, useState } from 'react';
import { draw, group, type Group, type SpringSetting } from '@buttery-ui/motion';
import { draggable, type Deceleration } from '@buttery-ui/motion/gestures';
import {
  CORNERS,
  HEIGHT,
  MARGIN,
  SNAP_POINTS,
  WIDTH,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
  nextCorner,
} from './pictureInPictureLayout';
import { translate } from './point';

export interface PictureInPictureProps {
  /** How the window springs into a corner: a Preset name, `{ duration, bounce }` or raw physics. */
  setting?: SpringSetting;
  /** How slippery the screen is: how far a throw is projected when picking a corner. */
  deceleration?: Deceleration;
  /** How far, in px, the window can be dragged past the corners, resisting more and more. */
  rubberBand?: number;
}

/** Where the window starts: the bottom-right corner. */
const START = CORNERS[2];

/**
 * The picture-in-picture window: drag the floating window and throw it, and it docks in the
 * corner its throw is heading for, carrying the pointer's velocity into the spring that takes it
 * there. A quick flick moves it at least one corner along, even a short one. Press it while it
 * is moving and it stops under the pointer. Past the corners it resists, like a scroll view at
 * its ends. "Next corner" moves it clockwise without a pointer.
 *
 * Built only on the public API of `@buttery-ui/motion`: one `draggable` connects the pointer to
 * the two Springs of a Group, with a Snap point at either side of each axis, so the corner is
 * picked one axis at a time from the Projection of the throw. One `draw` writes the window once
 * per frame. Nothing runs, and nothing re-renders, while the window is docked.
 */
export function PictureInPicture({ setting = 'smooth', deceleration = 'slippery', rubberBand = 80 }: PictureInPictureProps) {
  const windowRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Group<'x' | 'y'> | null>(null);

  useEffect(() => {
    const win = windowRef.current;
    if (!win) return;
    const pos = group({ x: START.x, y: START.y }, setting);
    const stop = draw(win, pos.springs, ({ x, y }) => ({ transform: translate({ x: x.value, y: y.value }) }));
    const drag = draggable(win, { ...pos.springs, snapPoints: SNAP_POINTS, rubberBand, deceleration });
    setPosition(pos);
    return () => {
      drag.dispose();
      stop();
      // Park the Springs, so nothing keeps running after unmount.
      pos.springs.x.jump(pos.springs.x.target);
      pos.springs.y.jump(pos.springs.y.target);
    };
  }, [setting, deceleration, rubberBand]);

  const toNextCorner = () => {
    if (position) position.setTarget(nextCorner(position.target));
  };

  return (
    <div className="font-sans" style={{ width: WIDTH }}>
      <div className="mb-4 flex items-end justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Picture in picture</h2>
          <p className="mt-1 max-w-sm text-sm text-neutral-600">
            Throw the window toward a corner and it docks there. Press it mid-flight to catch it.
          </p>
        </div>
        <button
          type="button"
          onClick={toNextCorner}
          className="shrink-0 cursor-pointer rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white active:scale-95"
        >
          Next corner
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-neutral-950" style={{ width: WIDTH, height: HEIGHT }}>
        {CORNERS.map((corner) => (
          <div
            key={`${corner.x},${corner.y}`}
            aria-hidden
            className="absolute rounded-xl border border-dashed border-white/15"
            style={{ left: corner.x, top: corner.y, width: WINDOW_WIDTH, height: WINDOW_HEIGHT }}
          />
        ))}
        <p className="absolute inset-x-0 text-center text-sm text-white/30" style={{ top: HEIGHT / 2 - 10 }}>
          Your app
        </p>
        <div
          ref={windowRef}
          role="img"
          aria-label="Picture-in-picture window"
          className="absolute top-0 left-0 flex cursor-grab touch-none flex-col justify-between overflow-hidden rounded-xl bg-gradient-to-br from-sky-400 to-indigo-600 shadow-2xl select-none active:cursor-grabbing"
          style={{ width: WINDOW_WIDTH, height: WINDOW_HEIGHT, padding: MARGIN / 2, transform: translate(START) }}
        >
          <span className="text-xs font-semibold tracking-widest text-white/80 uppercase">Now playing</span>
          <span className="h-1 overflow-hidden rounded-full bg-white/30">
            <span className="block h-full w-2/5 rounded-full bg-white" />
          </span>
        </div>
      </div>
    </div>
  );
}
