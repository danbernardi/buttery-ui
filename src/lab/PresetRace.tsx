import { useEffect, useRef, useState } from 'react';
import { animationFrameScheduler, describeSetting, spring, type Scheduler, type Spring } from '@buttery-ui/motion';
import { RACERS, TRACK, translateX } from './presetRaceLayout';

export interface PresetRaceProps {
  /** How long "Retarget at …ms" waits before sending every dot back, in ms. */
  retargetAfter?: number;
}

/**
 * The preset race: one dot per Preset, all given the same Target at the same moment, so the
 * difference between `snappy`, `smooth`, `bouncy` and `gentle` is plain to see. "Retarget at
 * …ms" sends them all back mid-flight, showing how each feel handles an Interruption.
 *
 * Built only on the public API of `@buttery-ui/motion`: each lane is one Spring created from a
 * Preset name, and its label is that Preset's `describeSetting()`. Nothing runs, and nothing
 * re-renders, while the dots are at Rest.
 */
export function PresetRace({ retargetAfter = 150 }: PresetRaceProps) {
  const dots = useRef<(HTMLDivElement | null)[]>([]);
  const [springs, setSprings] = useState<Spring[] | null>(null);
  /** The pending "send back" of "Retarget at …ms", cancelled by any other input. */
  const pendingRetarget = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(pendingRetarget.current), []);

  useEffect(() => {
    const draw = () => racers.forEach((s, i) => dots.current[i]?.style.setProperty('transform', translateX(s.value)));
    // A temporary stand-in until the package has `draw()` (ADR 0001): after each engine frame,
    // draw what it computed. Don't copy this as the pattern.
    const scheduler: Scheduler = {
      now: animationFrameScheduler.now,
      requestFrame: (callback) =>
        animationFrameScheduler.requestFrame((time) => {
          callback(time);
          draw();
        }),
    };
    const racers = RACERS.map((preset) => spring(0, preset, { scheduler }));
    draw();
    setSprings(racers);
    return () => racers.forEach((s) => s.jump(s.target));
  }, []);

  /** Gives every dot the same Target at once. */
  const sendAll = (x: number) => springs?.forEach((s) => s.setTarget(x));
  /** The far end of the track from where the dots are headed now. */
  const otherEnd = () => (springs?.[0].target === TRACK ? 0 : TRACK);

  const race = () => {
    clearTimeout(pendingRetarget.current);
    sendAll(otherEnd());
  };

  const retargetMidFlight = () => {
    clearTimeout(pendingRetarget.current);
    const there = otherEnd();
    sendAll(there);
    pendingRetarget.current = setTimeout(() => sendAll(TRACK - there), retargetAfter);
  };

  const reset = () => {
    clearTimeout(pendingRetarget.current);
    springs?.forEach((s, i) => {
      s.jump(0);
      dots.current[i]?.style.setProperty('transform', translateX(0));
    });
  };

  return (
    <div className="font-sans" style={{ width: TRACK + 160 }}>
      <div className="mb-4 flex items-end justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Preset race</h2>
          <p className="mt-1 max-w-sm text-sm text-neutral-600">
            Every dot gets the same Target at the same moment. Only the Preset differs.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={reset}
            className="cursor-pointer rounded-full bg-neutral-200 px-4 py-2 text-sm font-medium text-neutral-900 active:scale-95"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={retargetMidFlight}
            className="cursor-pointer rounded-full bg-neutral-200 px-4 py-2 text-sm font-medium text-neutral-900 active:scale-95"
          >
            Retarget at {retargetAfter}ms
          </button>
          <button
            type="button"
            onClick={race}
            className="cursor-pointer rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white active:scale-95"
          >
            Race
          </button>
        </div>
      </div>

      <ul className="flex flex-col gap-2 rounded-2xl bg-neutral-950 p-4">
        {RACERS.map((preset, i) => {
          const { duration, bounce } = describeSetting(preset);
          return (
            <li key={preset} className="flex items-center gap-4">
              <div className="w-28 shrink-0 text-right">
                <div className="text-sm font-medium text-white">{preset}</div>
                <code className="text-xs text-neutral-400">
                  {+duration.toFixed(2)}s · bounce {+bounce.toFixed(2)}
                </code>
              </div>
              <div className="relative h-10 border-l border-dashed border-white/20" style={{ width: TRACK }}>
                <div className="absolute inset-y-0 right-0 border-r border-dashed border-white/20" />
                <div
                  ref={(el) => {
                    dots.current[i] = el;
                  }}
                  role="img"
                  aria-label={`${preset} dot`}
                  className="absolute top-1 -left-4 size-8 rounded-full bg-amber-400 shadow-lg"
                  style={{ transform: translateX(0) }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
