/**
 * A yes-or-no preference that can change over time, read through `matches`. A `MediaQueryList`
 * from `matchMedia('(prefers-reduced-motion: reduce)')` is one.
 */
export interface MotionPreference {
  /** Whether reduced motion is wanted, right now. */
  readonly matches: boolean;
}

/**
 * The engine-wide Reduced motion setting, given to {@link setReducedMotion}:
 *
 * - `'system'` (the default): follow the OS `prefers-reduced-motion` preference, live.
 * - `true` or `false`: force it on or off, whatever the OS says.
 * - a {@link MotionPreference}: follow that instead of the OS, such as a fake in tests or an
 *   in-app setting.
 */
export type ReducedMotionSetting = boolean | 'system' | MotionPreference;

/**
 * What a Spring does in Reduced motion, chosen per Spring with its `reducedMotion` option:
 *
 * - `'snappy'` (the default): moves with the `snappy` Preset instead of its own setting, so it
 *   settles quickly with no overshoot.
 * - `'instant'`: Jumps straight to each new Target, with no motion.
 * - `'keep'`: moves as usual, for motion that is itself the content (such as a preview of a
 *   spring setting).
 */
export type ReducedMotionBehavior = 'snappy' | 'instant' | 'keep';

let setting: ReducedMotionSetting = 'system';
// The OS preference, looked up the first time it is needed, never at import.
let systemPreference: MotionPreference | undefined;

/**
 * Sets Reduced motion for the whole engine: follow the OS (the default), force it on or off,
 * or follow a given {@link MotionPreference}. It applies to every Spring from its next Target
 * (a move already under way finishes as it started), and to every Effect at once.
 *
 * @param next - `'system'`, `true`, `false` or a {@link MotionPreference}
 *   (see {@link ReducedMotionSetting}).
 *
 * @example
 * setReducedMotion(true); // an in-app "reduce motion" switch
 * setReducedMotion('system'); // back to following the OS
 */
export function setReducedMotion(next: ReducedMotionSetting): void {
  setting = next;
}

/**
 * Whether Reduced motion is in effect right now, from the setting given to
 * {@link setReducedMotion} (by default, the OS preference, read live). Recipes use it to
 * replace large spatial transitions with fades.
 *
 * Safe without a browser: where there is no OS preference to read, it is `false`.
 *
 * @param own - A setting to read instead of the engine one, such as a Spring's own
 *   `reducedMotionSetting`: `true` or `false`, `'system'` for the OS preference (whatever the
 *   engine setting is), or a {@link MotionPreference}. Defaults to the engine setting.
 *
 * @example
 * if (isReducedMotion()) fadeIn(sheet);
 * else slideIn(sheet);
 */
export function isReducedMotion(own: ReducedMotionSetting = setting): boolean {
  if (typeof own === 'boolean') return own;
  if (own !== 'system') return own.matches;
  // The core compiles without the DOM lib, and matchMedia is missing outside a browser
  // (server rendering, tests): then there is no preference, so motion is not reduced.
  systemPreference ??= (globalThis as { matchMedia?: (query: string) => MotionPreference }).matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  ) ?? { matches: false };
  return systemPreference.matches;
}
