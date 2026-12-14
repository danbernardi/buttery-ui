import { animationFrameScheduler, loopFor, type Job, type Scheduler } from './scheduler.js';
import { solveSpring, type PhysicsSetting } from './solver.js';

export type { PhysicsSetting };

export interface SpringOptions {
  /** Where frames and time come from. Defaults to {@link animationFrameScheduler}. */
  scheduler?: Scheduler;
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
  /**
   * Subscribes `listener` to `event`. Returns a function that unsubscribes it.
   *
   * @example
   * const off = x.on('change', ({ value }) => console.log(value));
   * off();
   */
  on<E extends keyof SpringEvents>(event: E, listener: (payload: SpringEvents[E]) => void): () => void;
}

/** The events a {@link Spring} emits, each with the payload its listeners receive. */
export interface SpringEvents {
  /** Every frame the Spring moves: its value and velocity in that frame. */
  change: Motion;
  /** The Spring left Rest and started moving. */
  start: undefined;
  /** The Spring came to Rest at its Target. */
  rest: undefined;
  /** A moving Spring was given a new Target (a Retarget). */
  retarget: { previousTarget: number; target: number };
}

/** A Spring's value and velocity (units per second) at one moment. */
export interface Motion {
  value: number;
  velocity: number;
}

/** Distance from the Target that counts as arrived, in the value's own units. */
const REST_DELTA = 0.001;
/** Speed that counts as stopped, in units per second. */
const REST_SPEED = 0.01;

/**
 * Creates a Spring at Rest at `initial`.
 *
 * @example
 * const x = spring(0, { stiffness: 300, damping: 20 });
 * x.setTarget(100);
 */
export function spring(initial: number, setting: PhysicsSetting, { scheduler = animationFrameScheduler }: SpringOptions = {}): Spring {
  const loop = loopFor(scheduler);
  // The current curve: it left `from` at time `t0` with velocity `v0`, heading for `target`.
  let from = initial;
  let target = initial;
  let v0 = 0;
  let t0 = 0;
  let moving = false;

  const listeners: { [E in keyof SpringEvents]?: Set<(payload: never) => void> } = {};
  const emit = <E extends keyof SpringEvents>(event: E, payload: SpringEvents[E]) => {
    listeners[event]?.forEach((listener) => (listener as (payload: SpringEvents[E]) => void)(payload));
  };

  const sample = (time: number): Motion => {
    if (!moving) return { value: target, velocity: 0 };
    const { position, velocity } = solveSpring(setting, from - target, v0, Math.max(0, time - t0) / 1000);
    return { value: target + position, velocity };
  };

  const step: Job = (time) => {
    // A Jump already brought it to Rest since the last frame.
    if (!moving) return false;
    const motion = sample(time);
    if (Math.abs(motion.value - target) < REST_DELTA && Math.abs(motion.velocity) < REST_SPEED) {
      moving = false;
    }
    emit('change', sample(time));
    if (!moving) emit('rest', undefined);
    return moving;
  };

  return {
    get value() {
      return sample(loop.time()).value;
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
      const previousTarget = target;
      from = motion.value;
      v0 = velocity ?? motion.velocity;
      t0 = time;
      target = next;
      if (moving) {
        emit('retarget', { previousTarget, target });
      } else if (from !== target || v0 !== 0) {
        moving = true;
        loop.start(step);
        emit('start', undefined);
      }
    },
    jump(value) {
      const wasMoving = moving;
      const changed = wasMoving || value !== target;
      from = target = value;
      v0 = 0;
      // At Rest from now on; the loop drops this spring on its next frame.
      moving = false;
      if (changed) emit('change', { value, velocity: 0 });
      if (wasMoving) emit('rest', undefined);
    },
    on(event, listener) {
      const set = (listeners[event] ??= new Set());
      set.add(listener);
      return () => set.delete(listener);
    },
  };
}
