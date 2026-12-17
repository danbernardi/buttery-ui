import { decelerationRate, type Deceleration } from './deceleration.js';
import { clamp, type Bounds } from './bounds.js';
import { listeners } from './listeners.js';
import { isReducedMotion, type ReducedMotionBehavior } from './reduced.js';
import { animationFrameScheduler, loopFor, type Job, type Scheduler } from './scheduler.js';
import { toPhysics, type SpringSetting } from './settings.js';
import { curveFor, solveCurve, type PhysicsSetting } from './solver.js';
import { moved, watchers, type Watchable } from './source.js';

export type { PhysicsSetting };

/** Options for {@link spring}. */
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
  /**
   * What this Spring does while Reduced motion is in effect (see {@link isReducedMotion}):
   * `'snappy'` moves with the `snappy` Preset, settling quickly with no overshoot; `'instant'`
   * Jumps straight to each new Target; `'keep'` moves as usual, for motion that is itself the
   * content. It applies from each new Target. Defaults to `'snappy'`.
   */
  reducedMotion?: ReducedMotionBehavior;
}

/** Options for {@link Spring.setTarget}. */
export interface SetTargetOptions {
  /**
   * Velocity to start from, in units per second, instead of the current one:
   * a Velocity handoff, e.g. from a pointer Release.
   */
  velocity?: number;
}

/** Options for {@link Spring.coast}. */
export interface CoastOptions {
  /** Velocity to glide from, in units per second, as a Release reports it. Defaults to the current one. */
  velocity?: number;
  /**
   * How quickly it slows: a Preset name or a raw rate (see {@link Deceleration}).
   * Defaults to `'slippery'`.
   */
  deceleration?: Deceleration;
  /**
   * Where the glide must stay. At the moment it crosses a bound, the Spring becomes a spring
   * move toward that bound, with its velocity at that instant and its own setting, as native
   * scroll views do. A Coast that starts beyond a bound springs back to it at once.
   */
  bounds?: Bounds;
}

/**
 * A number that moves toward its Target with damped spring physics, or Coasts on its velocity
 * to a stop.
 */
export interface Spring {
  /** The current value, as of the current frame. */
  readonly value: number;
  /** The current velocity in units per second, as of the current frame. */
  readonly velocity: number;
  /**
   * The value the Spring is moving toward. During a Coast, where it will stop: its Projection,
   * clamped to the bounds.
   */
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
   * Retarget, a Coast or a Jump interrupts it first. It resolves at once if there is nowhere to
   * move, and it never rejects.
   *
   * In Reduced motion it moves with the `snappy` Preset instead, or Jumps to `target` and
   * resolves `{ finished: true }` at once, as the Spring's `reducedMotion` option says.
   *
   * @example
   * const { finished } = await x.setTarget(100);
   * if (finished) showNextStep();
   */
  setTarget(target: number, options?: SetTargetOptions): Promise<SpringResult>;
  /**
   * Glides on the current velocity (or `velocity`), slowing at a steady rate with no spring
   * force, to Rest exactly at its Projection (see {@link projection}), or springs back to a bound
   * it crosses. Meanwhile `target` reads where it will stop: the Projection, clamped to the
   * bounds. A moving Spring continues from its current position and velocity.
   *
   * Events and the promise behave as for {@link Spring.setTarget}: `start` if it was at Rest,
   * `retarget` (to that same point) if it was moving, `change` every frame, `rest` at the stop.
   * A later `setTarget`, Coast or Jump interrupts it; {@link Spring.shift} moves the glide and
   * its stopping point together; {@link Spring.setSetting} applies only to the spring move at a
   * bound.
   *
   * In Reduced motion it glides on the `sticky` Preset (or the given deceleration, if
   * stickier), or Jumps to where it would stop, as the Spring's `reducedMotion` option says.
   *
   * @returns A promise that resolves `{ finished: true }` once it comes to Rest, or
   * `{ finished: false }` if interrupted first. It never rejects.
   *
   * @example
   * x.coast({ velocity: release.velocity, bounds: { min: 0, max: 400 } });
   */
  coast(options?: CoastOptions): Promise<SpringResult>;
  /**
   * Moves straight to `value` with zero velocity and no motion (a Jump), at Rest.
   * Fires `change` if the value changed, then `rest` if the Spring was moving; the
   * pending `setTarget` promise resolves `{ finished: false }`.
   */
  jump(value: number): void;
  /**
   * Changes the setting: a Preset name, `{ duration, bounce }` or raw physics (see
   * {@link SpringSetting}). A moving Spring continues from its current position and
   * velocity under the new setting, with no jump; it is not an
   * Interruption, so no event fires and the pending `setTarget` promise stays pending.
   * The setting is read once, when given: to change it, call this again rather than
   * changing the object passed.
   */
  setSetting(setting: SpringSetting): void;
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
  /** The Spring left Rest and started moving, from a `setTarget` or `coast` call. */
  start: undefined;
  /**
   * The Spring came to Rest: in the frame it settles at its Target, which ends a Coast too
   * (after that frame's `change`), or at once when a Jump stops it mid-flight.
   */
  rest: undefined;
  /**
   * A moving Spring was given a new Target (a Retarget), fired from `setTarget`, or from
   * `coast` with the Projection, clamped to the bounds, as the new Target.
   */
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
   * `true` if the Spring came to Rest at the end of this move; `false` if a Retarget, a Coast or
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

/** The default rest distance, as a fraction of the distance a move travels. */
const REST_FRACTION = 0.001;
/** The smallest default rest distance, in the value's own units. */
const REST_MIN = 1e-6;
/** The default rest speed, in units per second, per unit of rest distance. */
const REST_SPEED_RATIO = 10;
/** The curve constants of the `snappy` Preset: what a Spring moves with in Reduced motion. */
const SNAPPY = /* @__PURE__ */ curveFor(toPhysics('snappy'));

/**
 * Creates a Spring at Rest at `initial`.
 *
 * @param initial - The starting value, which is also the first Target.
 * @param setting - How it moves: a Preset name, `{ duration, bounce }` or
 *   `{ stiffness, damping, mass }` (see {@link SpringSetting}). Defaults to `'smooth'`. Read
 *   once: change it later with {@link Spring.setSetting}.
 * @param options - Where frames come from, and Rest thresholds.
 *
 * @example
 * const x = spring(0, 'snappy');
 * x.setTarget(100);
 */
export function spring(
  initial: number,
  setting?: SpringSetting,
  {
    scheduler = animationFrameScheduler,
    restDistance: givenRestDistance,
    restSpeed: givenRestSpeed,
    reducedMotion = 'snappy',
  }: SpringOptions = {},
): Spring {
  const loop = loopFor(scheduler);
  /** Whether Reduced motion is in effect with `behavior` as this Spring's choice. */
  const reduced = (behavior: ReducedMotionBehavior) => reducedMotion === behavior && isReducedMotion();
  // The curve constants of `setting`, computed once per setting rather than on every move.
  let settingCurve = curveFor(toPhysics(setting));
  /** The curve constants to move with under `setting`: the `snappy` Preset's in Reduced motion. */
  const curveNow = () => (reduced('snappy') ? SNAPPY : settingCurve);
  // The constants of the current curve.
  let curve = settingCurve;
  // The current curve: at time `t0` it was `d0` away from `target`, moving at `v0`. Kept as a
  // displacement from `target`, so a Shift moves only `target` and leaves the curve untouched.
  // In a spring move `target` is the Target; in a Coast it is the Projection (see `restAt`).
  let d0 = 0;
  let target = initial;
  let v0 = 0;
  let t0 = 0;
  let moving = false;
  // A Coast's deceleration rate per second, or 0 in a spring move. In a Coast the displacement
  // from the Projection shrinks as d0·e^(-rate·t), so velocity is -rate times it.
  let rate = 0;
  // Where the current move comes to Rest, which the public `target` reads: the Target of a
  // spring move, or a Coast's Projection clamped to its bounds. A Coast crosses its bound at
  // `crossAt` (Infinity if it never does).
  let restAt = initial;
  let crossAt = Infinity;
  // Rest thresholds of the current move: it may come to Rest once within `restDistance` of the
  // Target and slower than `restSpeed`.
  let restDistance = 0;
  let restSpeed = 0;
  /** Sets the Rest thresholds of a move that travels `travel`. */
  const settleWithin = (travel: number) => {
    restDistance = givenRestDistance ?? Math.max(REST_MIN, REST_FRACTION * travel);
    restSpeed = givenRestSpeed ?? REST_SPEED_RATIO * restDistance;
  };
  /**
   * Sets the Rest thresholds of a spring move from how far it travels: the distance to the
   * Target, plus how far its velocity alone would carry it (velocity over the undamped angular
   * frequency).
   */
  const settleSpring = () => settleWithin(Math.abs(d0) + Math.abs(v0) / curve.w0);
  // Resolves the promise of the Target being moved to, if any.
  let pending: ((result: SpringResult) => void) | undefined;
  /** Hands back the pending promise's resolver, leaving none pending. */
  const takePending = () => {
    const resolve = pending;
    pending = undefined;
    return resolve;
  };
  /**
   * Tells listeners a Spring at Rest moved with no motion (a Jump or a Shift). It reads the time
   * first, as any reading does: a listener may start a frame job (a draw), after which the loop
   * holds its time until the next frame, so a Target set right after would otherwise start from
   * the last frame's time, however long ago, and leap ahead on the next frame.
   */
  const placed = (value: number) => {
    loop.time();
    emit('change', { value, velocity: 0 });
  };

  const events = listeners<SpringEvents>();
  const emit = <E extends keyof SpringEvents>(event: E, payload: SpringEvents[E]) => {
    // Every change also tells draw() and onFrame() (internally, with the loop to draw on).
    if (event === 'change') moved(self, loop);
    events.emit(event, payload);
  };

  // The Sample at loop time `sampled.at`, kept so every reader in a frame shares one solve. Any
  // change to the curve clears it (see `unsample`); a new loop time misses it. Kept as fields of
  // one object, which hold numbers in place, so updating it every frame allocates nothing.
  const sampled = { at: NaN, value: initial, velocity: 0 };
  /** Forgets the kept Sample, so the next read solves the current curve. */
  const unsample = () => {
    sampled.at = NaN;
  };

  /** Brings the kept Sample up to `time`, solving the curve only if it is not already there. */
  const sample = (time: number) => {
    if (time === sampled.at) return;
    sampled.at = time;
    if (!moving) {
      sampled.value = target;
      sampled.velocity = 0;
      return;
    }
    if (time >= crossAt) {
      // The Coast crossed its bound: from that instant, a spring move toward the bound.
      const d = d0 * Math.exp((rate * (t0 - crossAt)) / 1000);
      v0 = -rate * d;
      d0 = d + target - restAt;
      target = restAt;
      t0 = crossAt;
      rate = 0;
      crossAt = Infinity;
      curve = curveNow();
      settleSpring();
    }
    const t = Math.max(0, time - t0) / 1000;
    if (rate) {
      const d = d0 * Math.exp(-rate * t);
      sampled.value = target + d;
      sampled.velocity = -rate * d;
      return;
    }
    const { position, velocity } = solveCurve(curve, d0, v0, t);
    sampled.value = target + position;
    sampled.velocity = velocity;
  };

  /**
   * Starts a new curve from where the Spring is now, toward `to`, under the physics of the
   * current setting: from the current velocity, or from `velocity` if given.
   */
  const restart = (to: number, velocity?: number) => {
    const time = loop.time();
    sample(time);
    curve = curveNow();
    d0 = sampled.value - to;
    v0 = velocity ?? sampled.velocity;
    t0 = time;
    restAt = target = to;
    rate = 0;
    crossAt = Infinity;
    unsample();
  };

  /**
   * Begins the move just set up, after the Spring was moving toward `previousTarget`: the
   * events, and the promise of its end (see {@link Spring.setTarget}).
   */
  const begin = (previousTarget: number) => {
    takePending()?.({ finished: false });
    let resolve!: (result: SpringResult) => void;
    const result = new Promise<SpringResult>((r) => (resolve = r));
    // Pending before any listener runs, so a listener's own Retarget interrupts it.
    pending = resolve;
    if (moving) {
      emit('retarget', { previousTarget, target: restAt });
    } else if (d0 !== 0 || v0 !== 0) {
      moving = true;
      loop.start(step);
      emit('start', undefined);
    } else {
      pending = undefined;
      resolve({ finished: true });
    }
    return result;
  };

  const step: Job = (time) => {
    // A Jump already brought it to Rest since the last frame.
    if (!moving) return false;
    sample(time);
    let arrived: typeof pending;
    if (Math.abs(sampled.value - target) < restDistance && Math.abs(sampled.velocity) < restSpeed) {
      moving = false;
      // A Coast that settles just short of its bound rests at the bound.
      target = restAt;
      unsample();
      // Taken before any listener runs, so a listener's new Target gets a promise of its own.
      arrived = takePending();
    }
    // At Rest, the sample is exactly the Target with zero velocity.
    emit('change', moving ? { value: sampled.value, velocity: sampled.velocity } : { value: target, velocity: 0 });
    if (!moving) emit('rest', undefined);
    arrived?.({ finished: true });
    return moving;
  };

  const self: Spring & Watchable = {
    [watchers]: undefined,
    get value() {
      sample(loop.time());
      return sampled.value;
    },
    get velocity() {
      sample(loop.time());
      return sampled.velocity;
    },
    get target() {
      return restAt;
    },
    setTarget(next, { velocity } = {}) {
      if (reduced('instant')) {
        self.jump(next);
        return Promise.resolve({ finished: true });
      }
      const previousTarget = restAt;
      restart(next, velocity);
      settleSpring();
      return begin(previousTarget);
    },
    coast({ velocity, deceleration, bounds = {} } = {}) {
      sample(loop.time());
      const x = sampled.value;
      const v = velocity ?? sampled.velocity;
      // One that starts beyond a bound springs back to it at once.
      const within = clamp(x, bounds);
      if (within !== x) return self.setTarget(within, { velocity: v });
      // Glides as `projection()` says: on `sticky` in Reduced motion, unless this Spring keeps
      // its motion.
      const r = decelerationRate(deceleration, reducedMotion !== 'keep' && isReducedMotion());
      const to = x + v / r;
      // Where it comes to Rest: at the bound it would cross, or at its Projection.
      const end = clamp(to, bounds);
      if (reduced('instant')) {
        self.jump(end);
        return Promise.resolve({ finished: true });
      }
      const previousTarget = restAt;
      restart(to, v);
      rate = r;
      restAt = end;
      // It reaches the bound when d0·e^(-rate·t) = end - to.
      if (end !== to) crossAt = t0 + (1000 * Math.log(d0 / (end - to))) / r;
      settleWithin(Math.abs(d0));
      return begin(previousTarget);
    },
    jump(value) {
      const wasMoving = moving;
      const changed = wasMoving || value !== target;
      restAt = target = value;
      d0 = v0 = 0;
      // At Rest from now on; the loop drops this spring on its next frame.
      moving = false;
      unsample();
      takePending()?.({ finished: false });
      if (changed) placed(value);
      if (wasMoving) emit('rest', undefined);
    },
    setSetting(next) {
      // Not a new move: the Target and the move's Rest thresholds stay as they are. A Coast
      // keeps gliding, and uses the new setting only for a spring move at its bound.
      settingCurve = curveFor(toPhysics(next));
      if (!rate) restart(target);
    },
    shift(delta) {
      target += delta;
      restAt += delta;
      unsample();
      // A moving Spring reports its new position on the next frame, as usual.
      if (!moving && delta !== 0) placed(target);
    },
    on: events.on,
  };
  return self;
}
