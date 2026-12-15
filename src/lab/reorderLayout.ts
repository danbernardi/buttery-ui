/** The reorder demo's items, and the ways its buttons reorder them. */

/** One card in the list: its name, and its height in px, uneven so that moves differ. */
export interface Item {
  name: string;
  height: number;
  color: string;
}

export const ITEMS: Item[] = [
  { name: 'One', height: 48, color: 'from-amber-300 to-orange-500' },
  { name: 'Two', height: 80, color: 'from-sky-400 to-indigo-600' },
  { name: 'Three', height: 48, color: 'from-emerald-300 to-teal-600' },
  { name: 'Four', height: 104, color: 'from-rose-300 to-pink-600' },
  { name: 'Five', height: 64, color: 'from-violet-300 to-purple-600' },
];

/** The width of the list, in px. */
export const WIDTH = 320;

/** How often, in ms, "Keep shuffling" shuffles: faster than a move settles, so every shuffle lands mid-flight. */
export const SHUFFLE_EVERY = 300;

/** Moves the first item to the end. */
export const rotate = <T>([first, ...rest]: T[]): T[] => [...rest, first];

/** The items in reverse order. */
export const reverse = <T>(order: T[]): T[] => [...order].reverse();

/**
 * The items in a random order (Fisher-Yates, drawing from `random`), never the order they were
 * in: a shuffle that changed nothing is rotated instead.
 */
export function shuffle<T>(order: T[], random: () => number = Math.random): T[] {
  const next = [...order];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next.every((item, i) => item === order[i]) ? rotate(next) : next;
}
