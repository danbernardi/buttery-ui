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
   * their current velocity.
   */
  velocity?: Partial<Record<K, number>>;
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
  /**
   * Sets new Targets for the keys given; the other members are left alone. Each member
   * set continues from its current position and velocity (see {@link Spring.setTarget}).
   *
   * @returns A promise that resolves `{ finished: true }` once the whole Group is at Rest
   * with each key set still at its Target here, or `{ finished: false }` as soon as one of
   * those members is interrupted (by a Retarget or a Jump, through the Group or on its own).
   * Setting other keys does not interrupt it. It never rejects.
   *
   * @example
   * const { finished } = await box.setTarget({ x: 100, y: 40 });
   */
  setTarget(targets: Partial<Record<K, number>>, options?: GroupSetTargetOptions<K>): Promise<SpringResult>;
  /**
   * Changes every member's setting at once, mid-flight, with no jump (see
   * {@link Spring.setSetting}). To change one member only, call it on that member.
   */
  setSetting(setting: SpringSetting): void;
  /**
   * Subscribes `listener` to `event` (see {@link GroupEvents}). Listeners run
   * synchronously, in the order they subscribed.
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
 * moving with `setting`.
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
  const springs = {} as Record<K, Spring>;
  const listeners: { [E in keyof GroupEvents]?: Set<(payload: undefined) => void> } = {};
  const emit = (event: keyof GroupEvents) => listeners[event]?.forEach((listener) => listener(undefined));
  // How many members are moving; the Group is at Rest when none is. Members start at Rest.
  let moving = 0;
  for (const key of keys) {
    const member = (springs[key] = spring(initial[key], setting, options));
    member.on('start', () => {
      if (!moving++) emit('start');
    });
    member.on('rest', () => {
      if (!--moving) emit('rest');
    });
  }
  const on: Group<K>['on'] = (event, listener) => {
    const set = (listeners[event] ??= new Set());
    set.add(listener);
    return () => set.delete(listener);
  };
  const read = (field: 'value' | 'velocity' | 'target') => {
    const out = {} as Record<K, number>;
    for (const key of keys) out[key] = springs[key][field];
    return out;
  };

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
    setTarget(targets, { velocity } = {}) {
      const set = keys.filter((key) => targets[key] !== undefined);
      const results = set.map((key) => springs[key].setTarget(targets[key]!, { velocity: velocity?.[key] }));
      return new Promise((resolve) => {
        // Once the Group is at Rest, the motion finished if every key set still has its Target.
        const conclude = () => resolve({ finished: set.every((key) => springs[key].target === targets[key]) });
        // One more than there are results, taken by the call below, so setting no key concludes too.
        let left = results.length + 1;
        const arrived = () => {
          if (--left > 0) return;
          if (!moving) return conclude();
          const off = on('rest', () => {
            off();
            conclude();
          });
        };
        for (const result of results) result.then(({ finished }) => (finished ? arrived() : resolve({ finished })));
        arrived();
      });
    },
    setSetting(next) {
      for (const key of keys) springs[key].setSetting(next);
    },
    on,
  };
}
