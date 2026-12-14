/**
 * @buttery-ui/motion: an interruptible spring engine.
 *
 * This entry has no import side effects and touches no browser globals.
 */
export { spring } from './spring.js';
export type {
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
export type { Group, GroupOptions } from './group.js';
export { animationFrameScheduler, createTestScheduler } from './scheduler.js';
export type { Scheduler, TestScheduler, TestSchedulerOptions } from './scheduler.js';
