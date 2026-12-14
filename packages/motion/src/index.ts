/**
 * @buttery-ui/motion: an interruptible spring engine.
 *
 * This entry has no import side effects and touches no browser globals.
 */
export { spring } from './spring.js';
export type {
  CoastOptions,
  Motion,
  PhysicsSetting,
  RetargetEvent,
  SetTargetOptions,
  Spring,
  SpringEvents,
  SpringOptions,
  SpringResult,
} from './spring.js';
export { group } from './group.js';
export type { Group, GroupCoastOptions, GroupEvents, GroupOptions, GroupSetTargetOptions } from './group.js';
export { animationFrameScheduler, createTestScheduler, timeControl } from './scheduler.js';
export type { Scheduler, TestScheduler, TestSchedulerOptions, TimeControl } from './scheduler.js';
export { draw, onFrame } from './draw.js';
export type { Dispose, Drawable, Samples, Sources, Style } from './draw.js';
export type { Source } from './source.js';
export { derive } from './derive.js';
export type { Derived } from './derive.js';
export { stretch, tilt } from './effects.js';
export type { Stretch, StretchOptions, TiltOptions } from './effects.js';
export { describeSetting, presets, toPhysics } from './settings.js';
export type { DurationSetting, PresetName, SpringSetting } from './settings.js';
export { isReducedMotion, setReducedMotion } from './reduced.js';
export type { MotionPreference, ReducedMotionBehavior, ReducedMotionSetting } from './reduced.js';
export { decelerations, projection } from './deceleration.js';
export type { Deceleration, DecelerationName } from './deceleration.js';
export type { Bounds } from './bounds.js';
