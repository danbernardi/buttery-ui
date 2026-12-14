import { spring, type PhysicsSetting, type Spring, type SpringOptions, type SpringResult } from './spring.js';

/** The events a {@link Group} emits; neither carries a payload. */
export interface GroupEvents {
  /** The Group left Rest: one of its members started moving while all were at Rest. */
  start: undefined;
  /** The Group came to Rest: the last moving member came to Rest. */
  rest: undefined;
}

/** Options for {@link group}. */
export type GroupOptions = SpringOptions;

/** Several named Springs that share a setting, are set together and rest together. */
export interface Group<K extends string> {
  /** The member Springs, by key. */
  readonly springs: { readonly [P in K]: Spring };
  /** Every member's current value, by key. */
  readonly value: Record<K, number>;
  /** Every member's current velocity in units per second, by key. */
  readonly velocity: Record<K, number>;
  /** Every member's Target, by key. */
  readonly target: Record<K, number>;
  setTarget(targets: Partial<Record<K, number>>, options?: GroupSetTargetOptions<K>): Promise<SpringResult>;
  on<E extends keyof GroupEvents>(event: E, listener: (payload: GroupEvents[E]) => void): () => void;
}

/** Options for {@link Group.setTarget}. */
export interface GroupSetTargetOptions<K extends string> {
  /**
   * Velocity to start from, per key, in units per second, instead of the current
   * one: a Velocity handoff, e.g. from a pointer Release.
   */
  velocity?: Partial<Record<K, number>>;
}

/** Creates a Group with one Spring per key of `initial`, each at Rest at its value. */
export function group<K extends string>(initial: Record<K, number>, setting: PhysicsSetting, options?: GroupOptions): Group<K> {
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
    on,
  };
}
