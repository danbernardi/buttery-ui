import type { PhysicsSetting } from './solver.js';

export type { PhysicsSetting };

/**
 * A spring's feel in human terms. Converts exactly to and from a {@link PhysicsSetting}
 * (see {@link toPhysics} and {@link describeSetting}).
 */
export interface DurationSetting {
  /**
   * How long the motion takes to feel finished, in seconds: the period of the spring's
   * undamped oscillation. Must be greater than 0.
   */
  duration: number;
  /**
   * How much it overshoots, between -1 and 1 (both excluded). 0 (the default) arrives as fast
   * as possible with no overshoot; above 0 it overshoots and wobbles more the closer to 1;
   * below 0 it creeps in more slowly, still with no overshoot.
   */
  bounce?: number;
}

/**
 * The name of a {@link presets | Preset}: a spring setting described by how it feels.
 *
 * - `snappy`: quick, with no overshoot.
 * - `smooth`: the default; quick, with a slight overshoot.
 * - `bouncy`: a visible overshoot and wobble.
 * - `gentle`: slow, with no overshoot, for large surfaces such as sheets and panels.
 */
export type PresetName = 'snappy' | 'smooth' | 'bouncy' | 'gentle';

/**
 * Any way of writing a spring setting: a {@link PresetName | Preset} name, a
 * {@link DurationSetting | `{ duration, bounce }`} feel, or raw {@link PhysicsSetting | `{ stiffness, damping, mass }`}.
 * Every API that takes a setting accepts all three, and defaults to `'smooth'`.
 *
 * @example
 * spring(0, 'bouncy');
 * spring(0, { duration: 0.4, bounce: 0.2 });
 * spring(0, { stiffness: 300, damping: 20 });
 */
export type SpringSetting = PresetName | DurationSetting | PhysicsSetting;

/**
 * The Presets, in duration and bounce terms.
 *
 * @example
 * describeSetting('smooth'); // same as presets.smooth
 */
export const presets: Readonly<Record<PresetName, Readonly<Required<DurationSetting>>>> = {
  snappy: { duration: 0.3, bounce: 0 },
  smooth: { duration: 0.45, bounce: 0.15 },
  bouncy: { duration: 0.55, bounce: 0.5 },
  gentle: { duration: 0.8, bounce: 0 },
};

const TAU = 2 * Math.PI;

/**
 * Converts any {@link SpringSetting} to raw physics. A {@link PhysicsSetting} is returned as
 * given; a Preset or {@link DurationSetting} becomes the physics with mass 1 that has exactly
 * that duration and bounce.
 *
 * @example
 * toPhysics({ duration: 0.5, bounce: 0 }); // { stiffness: 157.9…, damping: 25.13…, mass: 1 }
 */
export function toPhysics(setting: SpringSetting = 'smooth'): PhysicsSetting {
  if (typeof setting === 'string') setting = presets[setting];
  if ('stiffness' in setting) return setting;
  const { duration, bounce = 0 } = setting;
  const w0 = TAU / duration;
  // Damping ratio: 1 at bounce 0, falling toward 0 as bounce nears 1, growing without bound as it nears -1.
  const zeta = bounce < 0 ? 1 / (1 + bounce) : 1 - bounce;
  return { stiffness: w0 * w0, damping: 2 * zeta * w0, mass: 1 };
}

/**
 * Describes any {@link SpringSetting} by how it feels: its equivalent duration and bounce.
 * The inverse of {@link toPhysics}: converting one way and back gives the same values.
 *
 * @example
 * describeSetting({ stiffness: 400, damping: 30 }); // { duration: 0.314…, bounce: 0.25 }
 */
export function describeSetting(setting?: SpringSetting): Required<DurationSetting> {
  const { stiffness: k, damping: c, mass: m = 1 } = toPhysics(setting);
  const zeta = c / (2 * Math.sqrt(k * m));
  return { duration: TAU / Math.sqrt(k / m), bounce: zeta > 1 ? 1 / zeta - 1 : 1 - zeta };
}
