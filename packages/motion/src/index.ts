/**
 * @buttery-ui/motion: an interruptible spring engine.
 *
 * This entry has no import side effects and touches no browser globals.
 */
export { spring } from './spring.js';
export type { PhysicsSetting, SetTargetOptions, Spring, SpringOptions, SpringSetting } from './spring.js';
export { animationFrameScheduler, createTestScheduler } from './scheduler.js';
export type { Scheduler, TestScheduler, TestSchedulerOptions } from './scheduler.js';
