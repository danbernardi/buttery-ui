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
 *   settles quickly with no overshoot. Velocity toward the Target is capped at the most that
 *   doesn't overshoot, so it may drop when a move starts or is interrupted.
 * - `'instant'`: Jumps straight to each new Target, with no motion.
 * - `'keep'`: moves as usual, for motion that is itself the content (such as a preview of a
 *   spring setting).
 */
export type ReducedMotionBehavior = 'snappy' | 'instant' | 'keep';

let setting: ReducedMotionSetting = 'system';
/** The part of a `MediaQueryList` the OS preference is read from. */
interface SystemPreference extends MotionPreference {
  addEventListener(type: 'change', listener: () => void): void;
}
// The OS preference: read, and its listener attached, the first time it is needed, never at
// import; kept current from then on by the media query's `change` event.
let systemReduced: boolean | undefined;

/**
 * Sets Reduced motion for the whole engine: follow the OS (the default), force it on or off,
 * or follow a given {@link MotionPreference}. It applies to every Spring from its next Target
 * (a move already under way finishes as it started), and to every Effect at once. Under
 * `'system'`, a change in the OS is followed the same way, at once, with no reload.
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
 * {@link setReducedMotion} (by default, the OS preference). Recipes use it to replace large
 * spatial transitions with fades.
 *
 * The OS preference is read once, on first use, then kept current by its `change` event: a
 * change in the OS is followed at once, mid-animation too, with no reload.
 *
 * Safe without a browser: where there is no OS preference to read, it is `false`.
 *
 * @example
 * if (isReducedMotion()) fadeIn(sheet);
 * else slideIn(sheet);
 */
export function isReducedMotion(): boolean {
  if (typeof setting === 'boolean') return setting;
  if (setting !== 'system') return setting.matches;
  return followSystem();
}

/**
 * The OS preference, followed from the first call on (internal). A `useReducedMotion` calls it
 * before it listens to the OS itself, so on a change the engine is current by the time it asks.
 */
export function followSystem(): boolean {
  return (systemReduced ??= watchSystem());
}

/**
 * Reads the OS preference and keeps {@link systemReduced} current from the media query's
 * `change` event, so hot paths read a plain field instead of calling into the browser.
 */
function watchSystem(): boolean {
  // The core compiles without the DOM lib, and matchMedia is missing outside a browser
  // (server rendering, tests): then there is no preference, so motion is not reduced.
  const query = (globalThis as { matchMedia?: (query: string) => SystemPreference }).matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  query?.addEventListener('change', () => (systemReduced = query.matches));
  return query?.matches ?? false;
}
