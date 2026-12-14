import { spring, type PhysicsSetting, type Spring, type SpringOptions } from './spring.js';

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
  setTarget(targets: Partial<Record<K, number>>, options?: GroupSetTargetOptions<K>): void;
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
  for (const key of keys) springs[key] = spring(initial[key], setting, options);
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
    setTarget(targets, { velocity = {} } = {}) {
      for (const key of keys) {
        const next = targets[key];
        if (next !== undefined) springs[key].setTarget(next, { velocity: velocity[key] });
      }
    },
  };
}
