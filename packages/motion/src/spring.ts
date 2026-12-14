import { animationFrameScheduler, loopFor, type Job, type Scheduler } from './scheduler.js';
import { toPhysics, type SpringSetting } from './settings.js';
import { solveSpring, type Motion, type PhysicsSetting } from './solver.js';

export type { PhysicsSetting };

export interface SpringOptions {
  /** Where frames and time come from. Defaults to {@link animationFrameScheduler}. */
  scheduler?: Scheduler;
  /**
   * Distance from the Target, in the value's own units, within which the Spring may come to
   * Rest. By default it is relative to each move: 1/1000 of the distance travelled (counting the
   * momentum it starts with), with a tiny absolute minimum, so pixel and 0→1 Springs alike stop
   * when they visibly stop. Set it for unusual units.
   */
  restDistance?: number;
  /**
   * Speed, in units per second, below which the Spring may come to Rest (once it is also within
   * the rest distance). Defaults to 10 × the rest distance in effect.
   */
  restSpeed?: number;
}

export interface SetTargetOptions {
  /**
   * Velocity to start from, in units per second, instead of the current one:
   * a Velocity handoff, e.g. from a pointer Release.
   */
  velocity?: number;
}

/** A number that moves toward its Target with damped spring physics. */
export interface Spring {
  /** The current value, as of the current frame. */
  readonly value: number;
  /** The current velocity in units per second, as of the current frame. */
  readonly velocity: number;
  /** The value the Spring is moving toward. */
  readonly target: number;
  /**
   * Sets a new Target. A moving Spring continues from its current position and
   * velocity (a Retarget), so there is never a jump in motion.
   */
  setTarget(target: number, options?: SetTargetOptions): void;
  /** Moves straight to `value` with zero velocity and no motion (a Jump), at Rest. */
  jump(value: number): void;
}

/** The default rest distance, as a fraction of the distance a move travels. */
const REST_FRACTION = 0.001;
/** The smallest default rest distance, in the value's own units. */
const REST_MIN = 1e-6;
/** The default rest speed, in units per second, per unit of rest distance. */
const REST_SPEED_RATIO = 10;

/**
 * Creates a Spring at Rest at `initial`.
 *
 * @param initial - The starting value, which is also the first Target.
 * @param setting - How it moves: a Preset name, `{ duration, bounce }` or
 *   `{ stiffness, damping, mass }` (see {@link SpringSetting}). Defaults to `'smooth'`.
 * @param options - Where frames come from, and Rest thresholds.
 *
 * @example
 * const x = spring(0, 'snappy');
 * x.setTarget(100);
 */
export function spring(
  initial: number,
  setting?: SpringSetting,
  { scheduler = animationFrameScheduler, restDistance, restSpeed }: SpringOptions = {},
): Spring {
  const loop = loopFor(scheduler);
  const physics = toPhysics(setting);
  // Undamped angular frequency: turns a starting velocity into how far it would carry.
  const w0 = Math.sqrt(physics.stiffness / (physics.mass ?? 1));
  // The current curve: it left `from` at time `t0` with velocity `v0`, heading for `target`.
  let from = initial;
  let target = initial;
  let v0 = 0;
  let t0 = 0;
  let moving = false;
  // Rest thresholds of the current curve.
  let restAt = 0;
  let restBelow = 0;

  const sample = (time: number): Motion => {
    if (!moving) return { position: target, velocity: 0 };
    const { position, velocity } = solveSpring(physics, from - target, v0, Math.max(0, time - t0) / 1000);
    return { position: target + position, velocity };
  };

  const step: Job = (time) => {
    const { position, velocity } = sample(time);
    if (Math.abs(position - target) < restAt && Math.abs(velocity) < restBelow) {
      moving = false;
    }
    return moving;
  };

  return {
    get value() {
      return sample(loop.time()).position;
    },
    get velocity() {
      return sample(loop.time()).velocity;
    },
    get target() {
      return target;
    },
    setTarget(next, { velocity } = {}) {
      const time = loop.time();
      const motion = sample(time);
      from = motion.position;
      v0 = velocity ?? motion.velocity;
      t0 = time;
      target = next;
      // How far this move travels: the distance to the Target, plus how far its momentum alone would carry it.
      restAt = restDistance ?? Math.max(REST_MIN, REST_FRACTION * (Math.abs(from - target) + Math.abs(v0) / w0));
      restBelow = restSpeed ?? REST_SPEED_RATIO * restAt;
      if (!moving && (from !== target || v0 !== 0)) {
        moving = true;
        loop.start(step);
      }
    },
    jump(value) {
      from = target = value;
      v0 = 0;
      // At Rest from now on; the loop drops this spring on its next frame.
      moving = false;
    },
  };
}
