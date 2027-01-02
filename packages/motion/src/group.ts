import { deferErrors, listeners } from './listeners.js';
import type { Deceleration } from './deceleration.js';
import type { Bounds } from './bounds.js';
import { checkFinite } from './checks.js';
import type { SpringSetting } from './settings.js';
import { spring, type Spring, type SpringOptions, type SpringResult } from './spring.js';

/**
 * Options for {@link group}: the same as for {@link spring}, and given to every member
 * (the scheduler and any Rest thresholds).
 */
export type GroupOptions = SpringOptions;

/** Options for {@link Group.setTarget}. */
export interface GroupSetTargetOptions<K extends string> {
  /**
   * Velocity to start from, per key, in units per second, instead of that member's
   * current one: a Velocity handoff, e.g. from a pointer Release. Keys left out keep
   * their current velocity. Each is a finite number; anything else throws.
   */
  velocity?: Partial<Record<K, number>>;
}

/** Options for {@link Group.coast}. */
export interface GroupCoastOptions<K extends string> {
  /**
   * Velocity to glide from, per key, in units per second, as a Release reports it. Keys left
   * out glide on their current velocity. Each is a finite number; anything else throws.
   */
  velocity?: Partial<Record<K, number>>;
  /** How quickly every member slows (see {@link Deceleration}). Defaults to `'slippery'`. */
  deceleration?: Deceleration;
  /** Where each member must stay, per key (see {@link Spring.coast}). Keys left out are free. */
  bounds?: Partial<Record<K, Bounds>>;
}

/** The events a {@link Group} emits. Neither carries a payload. */
export interface GroupEvents {
  /** The Group left Rest: a member started moving while every member was at Rest. */
  start: undefined;
  /**
   * The Group came to Rest: the last moving member came to Rest. It fires once per
   * motion, right as that member's own `rest` fires, with every member at its Target.
   */
  rest: undefined;
}

/**
 * Several named Springs (such as x, y and scale) that share one setting, are set with
 * one call, and count as at Rest only once all of them are.
 *
 * A Group is sugar over single-number Springs: each member in {@link Group.springs}
 * stays a full Spring that can be read, set, jumped, shifted or given its own setting,
 * and the Group still tracks it.
 */
export interface Group<K extends string> {
  /**
   * The member Springs, by key. Each is usable on its own, e.g. to give one axis
   * different physics; the Group's events and promises take it into account.
   */
  readonly springs: { readonly [P in K]: Spring };
  /** Every member's current value, by key, as of the current frame. */
  readonly value: Record<K, number>;
  /** Every member's current velocity in units per second, by key, as of the current frame. */
  readonly velocity: Record<K, number>;
  /** Every member's Target, by key. */
  readonly target: Record<K, number>;
  /** Whether the Group is at Rest: every member is (see {@link Spring.atRest}). */
  readonly atRest: boolean;
  /**
   * Sets new Targets for the keys given; the other members are left alone. Each member
   * set continues from its current position and velocity (see {@link Spring.setTarget}).
   *
   * @returns A promise that resolves `{ finished: true }` once the whole Group is at Rest
   * with each key set still at its Target here, or `{ finished: false }` as soon as one of
   * those members is interrupted (by a Retarget or a Jump, through the Group or on its own).
   * Setting other keys does not interrupt it. It never rejects: a Target or velocity that is not
   * a finite number throws at the call, before any member moves.
   *
   * @example
   * const { finished } = await box.setTarget({ x: 100, y: 40 });
   */
  setTarget(targets: Partial<Record<K, number>>, options?: GroupSetTargetOptions<K>): Promise<SpringResult>;
  /**
   * Coasts every member at once, each on its own velocity and within its own bounds, all on
   * the same deceleration (see {@link Spring.coast}).
   *
   * @returns A promise that resolves `{ finished: true }` once the whole Group is at Rest
   * after every member's Coast came to Rest, or `{ finished: false }` as soon as one member
   * is interrupted. It never rejects: a velocity that is not a finite number throws at the call,
   * before any member moves.
   *
   * @example
   * box.coast({ velocity: release.velocity, bounds: { x: { min: 0, max: 400 } } });
   */
  coast(options?: GroupCoastOptions<K>): Promise<SpringResult>;
  /**
   * Changes every member's setting at once, mid-flight, with no jump (see
   * {@link Spring.setSetting}). To change one member only, call it on that member. An invalid
   * setting throws, and every member keeps the one it had.
   */
  setSetting(setting: SpringSetting): void;
  /**
   * Subscribes `listener` to `event` (see {@link GroupEvents}). Listeners run
   * synchronously, in the order they subscribed. One that throws stops nothing else, and its
   * error is thrown afterwards (see {@link Spring.on}): a call that sets several members sets
   * them all first.
   *
   * @returns A function that unsubscribes `listener`.
   *
   * @example
   * const off = box.on('rest', () => console.log('settled'));
   */
  on<E extends keyof GroupEvents>(event: E, listener: (payload: GroupEvents[E]) => void): () => void;
}

/**
 * Creates a Group with one Spring per key of `initial`, each at Rest at its value and
 * moving with `setting`. Throws for invalid input, as {@link spring} does.
 *
 * @param initial - The members' keys and starting values.
 * @param setting - How every member moves: a Preset name, `{ duration, bounce }` or raw
 * physics. Defaults to `'smooth'`.
 *
 * @example
 * const box = group({ x: 0, y: 0, scale: 1 }, 'snappy');
 * box.setTarget({ x: 100, scale: 1.2 });
 * box.on('rest', () => console.log('settled'));
 */
export function group<K extends string>(initial: Record<K, number>, setting?: SpringSetting, options?: GroupOptions): Group<K> {
  const keys = Object.keys(initial) as K[];
  for (const key of keys) checkFinite(initial[key], 'initial value', key);
  const springs = {} as Record<K, Spring>;
  const { on, emit } = listeners<GroupEvents>();
  // How many members are moving; the Group is at Rest when none is. Members start at Rest.
  let moving = 0;
  for (const key of keys) {
    const member = (springs[key] = spring(initial[key], setting, options));
    member.on('start', () => {
      if (!moving++) emit('start', undefined);
    });
    member.on('rest', () => {
      if (!--moving) emit('rest', undefined);
    });
  }
  const read = (field: 'value' | 'velocity' | 'target') => {
    const out = {} as Record<K, number>;
    for (const key of keys) out[key] = springs[key][field];
    return out;
  };

  /**
   * The promise of a Group move made of the members' `results`: `{ finished: false }` as soon
   * as one of them is; otherwise, once all are in and the Group is at Rest, `finished()`.
   */
  const together = (results: Promise<SpringResult>[], finished: () => boolean) =>
    new Promise<SpringResult>((resolve) => {
      // How many results have yet to resolve: one more than there are, taken by the call below,
      // so setting no key concludes too.
      let unresolved = results.length + 1;
      const oneResolved = () => {
        if (--unresolved > 0) return;
        if (!moving) return resolve({ finished: finished() });
        const off = on('rest', () => {
          off();
          resolve({ finished: finished() });
        });
      };
      for (const result of results) result.then(({ finished }) => (finished ? oneResolved() : resolve({ finished })));
      oneResolved();
    });

  return {
    springs,
    get value() {
      return read('value');
    },
    get velocity() {
      return read('velocity');
    },
    get target() {
      return read('target');
    },
    get atRest() {
      return !moving;
    },
    setTarget(targets, { velocity } = {}) {
      const set = keys.filter((key) => targets[key] !== undefined);
      // Every member is checked before any moves, so a call with an invalid value changes nothing.
      for (const key of set) checkFinite(targets[key], 'Target given to setTarget()', key);
      for (const key of keys) checkFinite(velocity?.[key] ?? 0, 'velocity given to setTarget()', key);
      // Every member is set, even if a listener of one throws.
      const results = deferErrors(() => set.map((key) => springs[key].setTarget(targets[key]!, { velocity: velocity?.[key] })));
      // Once the Group is at Rest, it is `finished` if every key set still has its Target.
      return together(results, () => set.every((key) => springs[key].target === targets[key]));
    },
    coast({ velocity, deceleration, bounds } = {}) {
      for (const key of keys) checkFinite(velocity?.[key] ?? 0, 'velocity given to coast()', key);
      const results = deferErrors(() =>
        keys.map((key) => springs[key].coast({ velocity: velocity?.[key], deceleration, bounds: bounds?.[key] })),
      );
      return together(results, () => true);
    },
    setSetting(next) {
      for (const key of keys) springs[key].setSetting(next);
    },
    on,
  };
}
