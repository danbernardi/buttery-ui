import { useEffect, useRef, useState } from 'react';
import { draw, group, onFrame, type SpringSetting } from '@buttery-ui/motion';
import { draggable, type Deceleration } from '@buttery-ui/motion/gestures';
import {
  BOUNDS,
  CAPTURE_RADIUS,
  DOCKS,
  HEIGHT,
  PUCK,
  START,
  WIDTH,
  captureOnce,
  captureSetting,
} from './flingToDockLayout';
import { translate } from './point';

export interface FlingToDockProps {
  /**
   * How the puck springs back at the edges, and the fastest it is pulled into a dock, for the
   * hardest throws (a slower throw is drawn in more gently): a Preset name, `{ duration, bounce }`
   * or raw physics.
   */
  setting?: SpringSetting;
  /** How slippery the stage is: how far a throw Coasts. */
  deceleration?: Deceleration;
  /** How close, in px, a thrown puck must pass to a dock to be captured by it. */
  radius?: number;
  /** How far, in px, the puck can be dragged past its bounds, resisting more and more. */
  rubberBand?: number;
}

/**
 * Fling to dock: drag the puck and throw it. It Coasts on its Release velocity, and when it
 * passes within the capture radius of a dock it is captured: it Retargets to that dock and
 * curves into it, keeping its position and velocity, so it never jumps. The pull is matched to
 * how fast the puck arrived, so a slow drift is drawn in gently and a hard throw snaps in. A throw that passes no
 * dock Coasts to a stop, and springs back at the edges. A dock captures once per throw, so the
 * puck can't flip between docks. Press it while it moves and it stops under the pointer.
 *
 * Proximity capture is not a `draggable` option: the demo builds it from the public API of
 * `@buttery-ui/motion`. One `draggable` with no Snap points makes the Group's two Springs Coast
 * on Release; one `onFrame` watches them and calls `setTarget` on the first dock in reach. The
 * Coast's promise, which the draggable's `settle` event carries, resolves `{ finished: true }`
 * only if nothing captured or caught the puck.
 */
export function FlingToDock({
  setting = 'snappy',
  deceleration = 'slippery',
  radius = CAPTURE_RADIUS,
  rubberBand = PUCK,
}: FlingToDockProps) {
  const puckRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('Throw the puck at a dock');
  const [docked, setDocked] = useState<number | null>(null);

  useEffect(() => {
    const puck = puckRef.current;
    if (!puck) return;
    const pos = group({ x: START.x, y: START.y }, setting);
    const stopDrawing = draw(puck, pos.springs, ({ x, y }) => ({ transform: translate({ x: x.value, y: y.value }) }));
    const drag = draggable(puck, { ...pos.springs, bounds: BOUNDS, rubberBand, deceleration });
    // The capture rule of the throw in flight, if any: armed on Release, dropped on a capture or a press.
    let capture: ReturnType<typeof captureOnce> | null = null;

    drag.on('press', () => {
      capture = null;
      // Undo the last capture's setting, so the next throw springs back at the edges with `setting`.
      pos.setSetting(setting);
    });
    drag.on('catch', () => setStatus('Caught'));
    drag.on('release', () => {
      setDocked(null);
      setStatus('Coasting');
      capture = captureOnce(DOCKS, radius, pos.value);
    });
    // Fires right after the Release that started the Coast (and after a tap or cancel, which arm
    // no capture). A capture or a Catch interrupts the Coast, so it finishes only on a miss.
    drag.on('settle', ({ result }) => {
      if (!capture) return;
      void result.then(({ finished }) => {
        if (finished) setStatus('Missed: no dock in reach');
      });
    });

    const stopWatching = onFrame(pos.springs, ({ x, y }) => {
      const i = capture?.({ x: x.value, y: y.value });
      if (i === undefined) return;
      capture = null;
      const dock = DOCKS[i];
      setStatus(`Captured by ${dock.name}`);
      // A pull matched to how fast the puck arrived, then a Retarget: from where it is, at the
      // speed it goes, so it curves in instead of jumping, or lurching forward.
      pos.setSetting(
        captureSetting({
          distance: Math.hypot(dock.x - x.value, dock.y - y.value),
          speed: Math.hypot(x.velocity, y.velocity),
          fastest: setting,
        }),
      );
      void pos.setTarget({ x: dock.x, y: dock.y }).then(({ finished }) => {
        if (!finished) return;
        setDocked(i);
        setStatus(`Docked in ${dock.name}`);
      });
    });

    return () => {
      stopWatching();
      drag.dispose();
      stopDrawing();
      // Park the Springs, so nothing keeps running after unmount.
      pos.springs.x.jump(pos.springs.x.target);
      pos.springs.y.jump(pos.springs.y.target);
    };
  }, [setting, deceleration, radius, rubberBand]);

  return (
    <div className="font-sans" style={{ width: WIDTH }}>
      <div className="mb-4 flex items-end justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Fling to dock</h2>
          <p className="mt-1 max-w-sm text-sm text-neutral-600">
            Throw the puck past a dock and it is pulled in. Press it mid-flight to catch it.
          </p>
        </div>
        <p role="status" className="shrink-0 text-sm font-medium text-neutral-900">
          {status}
        </p>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-neutral-950" style={{ width: WIDTH, height: HEIGHT }}>
        {DOCKS.map((dock, i) => (
          <div key={dock.name} aria-hidden>
            <div
              className="absolute rounded-full border border-dashed border-white/10"
              style={{
                left: dock.x + PUCK / 2 - radius,
                top: dock.y + PUCK / 2 - radius,
                width: radius * 2,
                height: radius * 2,
              }}
            />
            <div
              className={`absolute flex items-center justify-center rounded-full border-2 text-[10px] font-semibold tracking-widest uppercase transition-colors ${
                docked === i ? 'border-amber-300 text-amber-200' : 'border-white/25 text-white/40'
              }`}
              style={{ left: dock.x, top: dock.y, width: PUCK, height: PUCK }}
            >
              {dock.name}
            </div>
          </div>
        ))}
        <div
          ref={puckRef}
          role="img"
          aria-label="Puck"
          className="absolute top-0 left-0 cursor-grab touch-none rounded-full bg-gradient-to-br from-amber-300 to-orange-500 shadow-2xl select-none active:cursor-grabbing"
          style={{ width: PUCK, height: PUCK, transform: translate(START) }}
        />
      </div>
    </div>
  );
}
