import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SpringSetting } from '@buttery-ui/motion';
import { layout, type Layout } from '@buttery-ui/motion/layout';
import { ITEMS, SHUFFLE_EVERY, WIDTH, reverse, rotate, shuffle } from './reorderLayout';

export interface ReorderProps {
  /** How the cards move to their new places: a Preset name, `{ duration, bounce }` or raw physics. */
  setting?: SpringSetting;
}

/**
 * The reorder demo: a list whose order changes in the DOM at once, while every card springs
 * from where it was drawn to its new place. Reorder it again before it comes to Rest, or let "Keep
 * shuffling" do so several times a second, and each card carries on from where it is, at the
 * speed it is going, toward its newest place: it never jumps.
 *
 * Built only on the public API of `@buttery-ui/motion`: one `layout()` per card. Each button
 * calls `snapshot()` on every card, changes the order in state, and after React has rendered
 * the new order, `play()` springs every card that moved. A card that moves again mid-flight is
 * Shifted, keeping its velocity. A new setting reaches every card's Layout delta in place, with
`setSetting`, so it too applies mid-flight with no jump. Nothing runs, and nothing re-renders,
while the list is at Rest.
 */
export function Reorder({ setting = 'smooth' }: ReorderProps) {
  const [order, setOrder] = useState(() => ITEMS.map((item) => item.name));
  const [status, setStatus] = useState('At Rest');
  const [keepShuffling, setKeepShuffling] = useState(false);
  const elements = useRef(new Map<string, HTMLLIElement>());
  const layouts = useRef(new Map<string, Layout>());
  /** Counts the reorders played, so that only the latest one reports Rest. */
  const latest = useRef(0);

  useEffect(() => {
    const cards = layouts.current;
    for (const [name, el] of elements.current) cards.set(name, layout(el));
    return () => {
      for (const card of cards.values()) card.dispose();
      cards.clear();
    };
  }, []);

  // A new setting, in place: a card on its way carries on from where it is, at its speed.
  useEffect(() => {
    for (const card of layouts.current.values()) card.delta.setSetting(setting);
  }, [setting]);

  /** Snapshot → change the DOM (through state) → play, in the layout effect below. */
  const reorder = useCallback((next: (order: string[]) => string[]) => {
    for (const card of layouts.current.values()) card.snapshot();
    setStatus('Moving');
    setOrder(next);
  }, []);

  useLayoutEffect(() => {
    const plays = [...layouts.current.values()].map((card) => card.play());
    const current = ++latest.current;
    // At Rest once every card is at Rest in its new place, unless a later reorder came first.
    void Promise.all(plays).then(() => {
      if (current === latest.current) setStatus('At Rest');
    });
  }, [order]);

  useEffect(() => {
    if (!keepShuffling) return;
    const timer = setInterval(() => reorder(shuffle), SHUFFLE_EVERY);
    return () => clearInterval(timer);
  }, [keepShuffling, reorder]);

  const button =
    'cursor-pointer rounded-full px-4 py-2 text-sm font-medium active:scale-95 bg-neutral-900 text-white aria-pressed:bg-amber-400 aria-pressed:text-neutral-950';

  return (
    <div className="font-sans" style={{ width: WIDTH }}>
      <div className="mb-4 flex items-end justify-between gap-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Reorder</h2>
          <p className="mt-1 text-sm text-neutral-600">Reorder the list, then reorder it again before it comes to Rest.</p>
        </div>
        <p role="status" className="shrink-0 text-sm font-medium text-neutral-900">
          {status}
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => reorder(rotate)}>
          Move first to last
        </button>
        <button type="button" className={button} onClick={() => reorder(reverse)}>
          Reverse
        </button>
        <button type="button" className={button} onClick={() => reorder(shuffle)}>
          Shuffle
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={keepShuffling}
          onClick={() => setKeepShuffling((on) => !on)}
        >
          Keep shuffling
        </button>
      </div>

      <ol aria-label="Cards" className="flex flex-col gap-2 rounded-2xl bg-neutral-950 p-3">
        {order.map((name) => {
          const item = ITEMS.find((i) => i.name === name)!;
          return (
            <li
              key={name}
              ref={(el) => {
                if (el) elements.current.set(name, el);
              }}
              className={`flex items-center rounded-xl bg-gradient-to-br px-4 text-sm font-semibold text-white shadow-lg ${item.color}`}
              style={{ height: item.height }}
            >
              {name}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
