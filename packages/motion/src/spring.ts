import { animationFrameScheduler, loopFor, type Job, type Scheduler } from './scheduler.js';
import { solveSpring, type PhysicsSetting } from './solver.js';
import { moved } from './source.js';

export type { PhysicsSetting };

/** Options for {@link spring}. */
export interface SpringOptions {
  /** Where frames and time come from. Defaults to {@link animationFrameScheduler}. */
  scheduler?: Scheduler;
}

/** Options for {@link Spring.setTarget}. */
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
   *
   * Fires `start` if the Spring was at Rest and now moves, or `retarget` if it was
   * already moving. Any earlier pending promise resolves `{ finished: false }`.
   *
   * @returns A promise that resolves `{ finished: true }` once the Spring comes to
   * Rest at this Target (right after the `rest` event), or `{ finished: false }` if a
   * Retarget or a Jump interrupts it first. It resolves at once if there is nowhere to
   * move, and it never rejects.
   *
   * @example
   * const { finished } = await x.setTarget(100);
   * if (finished) showNextStep();
   */
  setTarget(target: number, options?: SetTargetOptions): Promise<SpringResult>;
  /**
   * Moves straight to `value` with zero velocity and no motion (a Jump), at Rest.
   * Fires `change` if the value changed, then `rest` if the Spring was moving; the
   * pending `setTarget` promise resolves `{ finished: false }`.
   */
  jump(value: number): void;
  /**
   * Changes the physics setting. A moving Spring continues from its current
   * position and velocity under the new setting, with no jump; it is not an
   * Interruption, so no event fires and the pending `setTarget` promise stays pending.
   */
  setSetting(setting: PhysicsSetting): void;
  /**
   * Moves the position and the Target by `delta` together, keeping velocity exactly
   * (a Shift): for a change of reference frame, such as a layout change, that must
   * not show as motion. It is not an Interruption: a moving Spring keeps its course
   * relative to the Target, and the pending `setTarget` promise stays pending.
   */
  shift(delta: number): void;
  /**
   * Subscribes `listener` to `event` (see {@link SpringEvents}). Listeners run
   * synchronously, in the order they subscribed.
   *
   * @returns A function that unsubscribes `listener`; it gets no events after that.
   *
   * @example
   * const off = x.on('change', ({ value }) => console.log(value));
   * off();
   */
  on<E extends keyof SpringEvents>(event: E, listener: (payload: SpringEvents[E]) => void): () => void;
}

/** The events a {@link Spring} emits, each with the payload its listeners receive. */
export interface SpringEvents {
  /**
   * The value moved: every frame while moving (the last one at the Target, with zero
   * velocity), and at once on a Jump, or on a Shift at Rest. Carries the new value and velocity.
   */
  change: Motion;
  /** The Spring left Rest and started moving, from a `setTarget` call. */
  start: undefined;
  /**
   * The Spring came to Rest: in the frame it settles at its Target (after that frame's
   * `change`), or at once when a Jump stops it mid-flight.
   */
  rest: undefined;
  /** A moving Spring was given a new Target (a Retarget), fired from `setTarget`. */
  retarget: RetargetEvent;
}

/** The payload of a Spring's `retarget` event. */
export interface RetargetEvent {
  /** The Target the Spring was moving toward when it was interrupted. */
  previousTarget: number;
  /** The new Target it now moves toward. */
  target: number;
}

/** How the motion toward a Target ended. */
export interface SpringResult {
  /**
   * `true` if the Spring came to Rest at this Target; `false` if a Retarget or
   * a Jump interrupted it first.
   */
  finished: boolean;
}

/** A Spring's value and velocity (units per second) at one moment. */
export interface Motion {
  /** The value, in its own units. */
  value: number;
  /** The velocity, in units per second. */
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
  // The current curve: at time `t0` it was `d0` away from `target`, moving at `v0`. Kept as a
  // displacement from the Target, so a Shift moves only `target` and leaves the curve untouched.
  let d0 = 0;
  let target = initial;
  let v0 = 0;
  let t0 = 0;
  let moving = false;
  // Resolves the promise of the Target being moved to, if any.
  let pending: ((result: SpringResult) => void) | undefined;
  /** Hands back the pending promise's resolver, leaving none pending. */
  const takePending = () => {
    const resolve = pending;
    pending = undefined;
    return resolve;
  };

  const listeners: { [E in keyof SpringEvents]?: Set<(payload: never) => void> } = {};
  const emit = <E extends keyof SpringEvents>(event: E, payload: SpringEvents[E]) => {
    // Every change also tells draw() and onFrame() (internally, with the loop to draw on).
    if (event === 'change') moved(self, loop);
    listeners[event]?.forEach((listener) => (listener as (payload: SpringEvents[E]) => void)(payload));
  };

  const sample = (time: number): Motion => {
    if (!moving) return { value: target, velocity: 0 };
    const { position, velocity } = solveSpring(setting, d0, v0, Math.max(0, time - t0) / 1000);
    return { value: target + position, velocity };
  };

  const step: Job = (time) => {
    // A Jump already brought it to Rest since the last frame.
    if (!moving) return false;
    const motion = sample(time);
    let arrived: typeof pending;
    if (Math.abs(motion.value - target) < REST_DELTA && Math.abs(motion.velocity) < REST_SPEED) {
      moving = false;
      // Taken before any listener runs, so a listener's new Target gets a promise of its own.
      arrived = takePending();
    }
    emit('change', sample(time));
    if (!moving) emit('rest', undefined);
    arrived?.({ finished: true });
    return moving;
  };

  const self: Spring = {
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
      d0 = motion.value - next;
      v0 = velocity ?? motion.velocity;
      t0 = time;
      target = next;
      takePending()?.({ finished: false });
      let resolve!: (result: SpringResult) => void;
      const result = new Promise<SpringResult>((r) => (resolve = r));
      // Pending before any listener runs, so a listener's own Retarget interrupts it.
      pending = resolve;
      if (moving) {
        emit('retarget', { previousTarget, target });
      } else if (d0 !== 0 || v0 !== 0) {
        moving = true;
        loop.start(step);
        emit('start', undefined);
      } else {
        pending = undefined;
        resolve({ finished: true });
      }
      return result;
    },
    jump(value) {
      const wasMoving = moving;
      const changed = wasMoving || value !== target;
      target = value;
      d0 = v0 = 0;
      // At Rest from now on; the loop drops this spring on its next frame.
      moving = false;
      takePending()?.({ finished: false });
      if (changed) emit('change', { value, velocity: 0 });
      if (wasMoving) emit('rest', undefined);
    },
    setSetting(next) {
      // Start a new curve from where this one is now, under the new physics.
      const time = loop.time();
      const motion = sample(time);
      d0 = motion.value - target;
      v0 = motion.velocity;
      t0 = time;
      setting = next;
    },
    shift(delta) {
      target += delta;
      // A moving Spring reports its new position on the next frame, as usual.
      if (!moving && delta !== 0) emit('change', { value: target, velocity: 0 });
    },
    on(event, listener) {
      const set = (listeners[event] ??= new Set());
      set.add(listener);
      return () => set.delete(listener);
    },
  };
  return self;
}
