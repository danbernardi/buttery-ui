import { useEffect, useRef, useState } from 'react';
import { draw, spring, tilt, type Spring, type SpringSetting } from '@buttery-ui/motion';
import { HEIGHT, TOSS, WIDTH, cardTransform } from './tiltCardLayout';

export interface TiltCardProps {
  /** How the card follows the pointer: a Preset name, `{ duration, bounce }` or raw physics. */
  setting?: SpringSetting;
  /** The most the card leans, in degrees, either way. */
  maxLean?: number;
}

/**
 * The tilt card: press anywhere on the stage and move, and the card follows the pointer through
 * two Springs, leaning into its motion; let go and it flies back to the center, settling flat.
 * "Toss" sends it to the other side.
 *
 * Built only on the public API of `@buttery-ui/motion`: the lean is the `tilt` Effect of each
 * Spring, a Derived value that follows its velocity and is neutral at Rest, so the card is flat
 * whenever it stops. One `draw` writes the card once per frame from all four values. Nothing
 * runs, and nothing re-renders, while the card is at Rest.
 */
export function TiltCard({ setting = 'smooth', maxLean = 25 }: TiltCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [axes, setAxes] = useState<{ x: Spring; y: Spring } | null>(null);
  /** Whether the pointer is pressed on the stage, so the card follows it. */
  const pressed = useRef(false);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const x = spring(0, setting);
    const y = spring(0, setting);
    const leanX = tilt(x, { max: maxLean });
    const leanY = tilt(y, { max: maxLean });
    const stop = draw(card, { x, y, leanX, leanY }, ({ x, y, leanX, leanY }) => ({
      transform: cardTransform({ x: x.value, y: y.value, leanX: leanX.value, leanY: leanY.value }),
    }));
    setAxes({ x, y });
    return () => {
      stop();
      leanX.dispose();
      leanY.dispose();
      // Park the Springs, so nothing keeps running after unmount.
      x.jump(x.target);
      y.jump(y.target);
    };
  }, [setting, maxLean]);

  /** Sends the card to a point given from the center of the stage. */
  const sendTo = (to: { x: number; y: number }) => {
    axes?.x.setTarget(to.x);
    axes?.y.setTarget(to.y);
  };

  /** Where `event` is, from the center of the stage. */
  const fromCenter = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pressed.current = true;
    sendTo(fromCenter(event));
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pressed.current) sendTo(fromCenter(event));
  };

  /** On Release, the card flies back to the center. */
  const release = () => {
    pressed.current = false;
    sendTo({ x: 0, y: 0 });
  };

  const toss = () => sendTo({ x: axes && axes.x.target > 0 ? -TOSS : TOSS, y: 0 });

  return (
    <div className="font-sans" style={{ width: WIDTH }}>
      <div className="mb-4 flex items-end justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Tilt card</h2>
          <p className="mt-1 max-w-sm text-sm text-neutral-600">
            Press and move: the card follows, leaning with its velocity. Let go and it settles flat.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => sendTo({ x: 0, y: 0 })}
            className="cursor-pointer rounded-full bg-neutral-200 px-4 py-2 text-sm font-medium text-neutral-900 active:scale-95"
          >
            Center
          </button>
          <button
            type="button"
            onClick={toss}
            className="cursor-pointer rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white active:scale-95"
          >
            Toss
          </button>
        </div>
      </div>

      <div
        role="application"
        aria-label="Stage: press and move to drag the card"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        className="relative flex cursor-grab touch-none items-center justify-center overflow-hidden rounded-2xl bg-neutral-950 select-none active:cursor-grabbing"
        style={{ width: WIDTH, height: HEIGHT }}
      >
        <div
          ref={cardRef}
          role="img"
          aria-label="Card"
          className="pointer-events-none flex h-44 w-32 flex-col justify-between rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 p-3 shadow-2xl"
          style={{ transform: cardTransform({ x: 0, y: 0, leanX: 0, leanY: 0 }) }}
        >
          <span className="text-xs font-semibold tracking-widest text-amber-950/70 uppercase">tilt</span>
          <span className="self-end text-2xl font-bold text-amber-950">♦</span>
        </div>
      </div>
    </div>
  );
}
