import { decelerationRate, type Deceleration } from './deceleration.js';
import { clamp, type Bounds } from './bounds.js';
import { checkFinite, checkPositive } from './checks.js';
import { emitTo, rethrow, subscribe, type Failure, type ListenerSets } from './listeners.js';
import { isReducedMotion, type ReducedMotionBehavior } from './reduced.js';
import { animationFrameScheduler, loopFor, type Job, type Loop, type Scheduler } from './scheduler.js';
import { toPhysics, type SpringSetting } from './settings.js';
import { curveFor, solveCurve, type Curve, type PhysicsSetting } from './solver.js';
import { moved, watchers, type Watchable, type Watcher } from './source.js';

export type { PhysicsSetting };

/** Options for {@link spring}. */
export interface SpringOptions {
  /** Where frames and time come from. Defaults to {@link animationFrameScheduler}. */
  scheduler?: Scheduler;
  /**
   * Distance from the Target, in the value's own units, within which the Spring may come to
   * Rest. By default it is relative to each move: 1/1000 of the distance travelled (counting the
   * momentum it starts with), with a tiny absolute minimum, so pixel and 0→1 Springs alike stop
   * when they visibly stop. Set it for unusual units. A finite number above 0; anything else throws.
   */
  restDistance?: number;
  /**
   * Speed, in units per second, below which the Spring may come to Rest (once it is also within
   * the rest distance). Defaults to 10 × the rest distance in effect. A finite number above 0;
   * anything else throws.
   */
  restSpeed?: number;
  /**
   * What this Spring does while Reduced motion is in effect (see {@link isReducedMotion}):
   * `'snappy'` moves with the `snappy` Preset, settling quickly with no overshoot, however fast
   * it was thrown (velocity toward the Target is capped, so it may drop there); `'instant'`
   * Jumps straight to each new Target; `'keep'` moves as usual, for motion that is itself the
   * content. It applies from each new Target. Defaults to `'snappy'`.
   */
  reducedMotion?: ReducedMotionBehavior;
}

/** Options for {@link Spring.setTarget}. */
export interface SetTargetOptions {
  /**
   * Velocity to start from, in units per second, instead of the current one:
   * a Velocity handoff, e.g. from a pointer Release. In Reduced motion, velocity toward the
   * Target is capped at the most that doesn't overshoot it. Any finite number; anything else
   * throws.
   */
  velocity?: number;
}

/** Options for {@link Spring.coast}. */
export interface CoastOptions {
  /**
   * Velocity to glide from, in units per second, as a Release reports it. Any finite number;
   * anything else throws. Defaults to the current one.
   */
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
   * Whether the Spring is at Rest: `false` from the call that starts it moving (`setTarget`,
   * `coast`) until its `rest` event, and `true` again from then on, or from a Jump.
   */
  readonly atRest: boolean;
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
   * resolves `{ finished: true }` at once, as the Spring's `reducedMotion` option says. With
   * `snappy` it never passes the Target: position stays continuous, but velocity toward the
   * Target may drop at once, to the most that doesn't overshoot.
   *
   * A `target` or `velocity` that is not a finite number throws at the call, and changes nothing.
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
   * When it glides into a bound it stops there, and one that starts beyond a bound returns to it
   * with no overshoot.
   *
   * A `velocity` that is not a finite number throws at the call, and changes nothing.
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
   * pending `setTarget` promise resolves `{ finished: false }`. A `value` that is not a finite
   * number throws, and changes nothing.
   */
  jump(value: number): void;
  /**
   * Changes the setting: a Preset name, `{ duration, bounce }` or raw physics (see
   * {@link SpringSetting}). A moving Spring continues from its current position and
   * velocity under the new setting, with no jump; it is not an
   * Interruption, so no event fires and the pending `setTarget` promise stays pending.
   * In Reduced motion, velocity may drop, as for {@link Spring.setTarget}.
   * The setting is read once, when given: to change it, call this again rather than
   * changing the object passed. An invalid setting throws, and the Spring keeps the one it had.
   */
  setSetting(setting: SpringSetting): void;
  /**
   * Moves the position and the Target by `delta` together, keeping velocity exactly
   * (a Shift): for a change of reference frame, such as a layout change, that must
   * not show as motion. It is not an Interruption: a moving Spring keeps its course
   * relative to the Target, and the pending `setTarget` promise stays pending. A `delta` that is
   * not a finite number throws, and changes nothing.
   */
  shift(delta: number): void;
  /**
   * Subscribes `listener` to `event` (see {@link SpringEvents}). Listeners run
   * synchronously, in the order they subscribed.
   *
   * A listener that throws stops nothing else: the other listeners run and the Spring's move
   * completes, with its `rest` event and promise. Then the first error is thrown: from the
   * frame if the event fired in one (so it reaches the console), else from the call that fired
   * it, such as `jump()` or `setTarget()`.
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

/** A Jump moved or stopped the Spring (internal, see {@link UntoldEvents}). */
const jumped: unique symbol = /* @__PURE__ */ Symbol('jumped');
/** The Spring was Shifted (internal, see {@link UntoldEvents}). */
const shifted: unique symbol = /* @__PURE__ */ Symbol('shifted');
/** A `setTarget()` or `coast()` ended within the call (internal, see {@link UntoldEvents}). */
const ended: unique symbol = /* @__PURE__ */ Symbol('ended');

/**
 * What the public events don't tell (internal): calls that change where a Spring is or was sent
 * without starting a move. `usePresence` needs them to tell an arrival from being held. None
 * fires on the way of an ordinary move, so they cost it nothing. Their listeners must not throw.
 */
interface UntoldEvents {
  /** A Jump that changed something, from `jump()` or an instant move. Fires before `change` and `rest`. */
  [jumped]: undefined;
  /** A Shift, by this amount. */
  [shifted]: number;
  /**
   * A `setTarget()` or `coast()` with nowhere to move, or an instant one, once it is at Rest. It
   * carries the Target it was sent to, or `undefined` for a Coast with no velocity, which was
   * sent nowhere.
   */
  [ended]: number | undefined;
}

/** Subscribes to what the public events of `x` don't tell (internal). Returns the unsubscribe. */
export function onUntold(
  x: Spring,
  on: { jump: () => void; shift: (delta: number) => void; end: (target: number | undefined) => void },
): () => void {
  // Every Spring is a SpringState, whose `on` takes any event.
  const subscribeTo = x.on as SpringState['on'];
  const offs = [subscribeTo(jumped, on.jump), subscribeTo(shifted, on.shift), subscribeTo(ended, on.end)];
  return () => offs.forEach((off) => off());
}

/** Every event a Spring emits, the internal ones included. */
type AllEvents = SpringEvents & UntoldEvents;

/** The default rest distance, as a fraction of the distance a move travels. */
const REST_FRACTION = 0.001;
/** The smallest default rest distance, in the value's own units. */
const REST_MIN = 1e-6;
/** The default rest speed, in units per second, per unit of rest distance. */
const REST_SPEED_RATIO = 10;
/** The curve constants of the `snappy` Preset: what a Spring moves with in Reduced motion. */
const SNAPPY = /* @__PURE__ */ curveFor(toPhysics('snappy'));

/**
 * A Spring (internal): one object that holds all its state, with all its logic shared between
 * Springs. Thousands may move at once, and a closure per function per Spring would cost several
 * times the memory of the state itself, which slows every frame (BRI-59).
 *
 * The public methods are getters, so that they can be taken off the Spring: each makes its bound
 * function on first use and keeps it. The frame path (`step`) calls none of them.
 *
 * The state is hidden by its types only. `#private` fields would hide it at runtime too, but
 * compile to a WeakMap lookup per access for ES2020, this package's target.
 */
class SpringState implements Spring, Watchable, Job {
  [watchers]: Set<Watcher> | undefined;

  // The current curve: at time `t0` it was `d0` away from `goal`, moving at `v0`. Kept as a
  // displacement from `goal`, so a Shift moves only `goal` and leaves the curve untouched.
  // In a spring move `goal` is the Target; in a Coast it is the Projection (see `restAt`).
  private d0 = 0;
  private goal: number;
  private v0 = 0;
  private t0 = 0;
  private moving = false;
  // A Coast's deceleration rate per second, or 0 in a spring move. In a Coast the displacement
  // from the Projection shrinks as d0·e^(-rate·t), so velocity is -rate times it.
  private rate = 0;
  // Where the current move comes to Rest, which the public `target` reads: the Target of a
  // spring move, or a Coast's Projection clamped to its bounds. A Coast crosses its bound at
  // `crossAt` (Infinity if it never does).
  private restAt: number;
  private crossAt = Infinity;
  // Rest thresholds of the current move: it may come to Rest once within `restDistance` of the
  // Target and slower than `restSpeed`.
  private restDistance = 0;
  private restSpeed = 0;
  // The Sample at loop time `sampledAt`, kept so every reader in a frame shares one solve. Any
  // change to the curve clears it (see `unsample`); a new loop time misses it.
  private sampledAt = NaN;
  private sampledValue: number;
  private sampledVelocity = 0;
  // The constants of the current curve.
  private curve: Curve;
  // Resolves the promise of the Target being moved to, if any.
  private pending: ((result: SpringResult) => void) | undefined = undefined;
  // The event listeners, created on first subscription.
  private listenerSets: ListenerSets<AllEvents> | undefined = undefined;
  // The public methods, each bound on first use (see the getters).
  private boundSetTarget: Spring['setTarget'] | undefined = undefined;
  private boundCoast: Spring['coast'] | undefined = undefined;
  private boundJump: Spring['jump'] | undefined = undefined;
  private boundSetSetting: Spring['setSetting'] | undefined = undefined;
  private boundShift: Spring['shift'] | undefined = undefined;
  private boundOn: (<E extends keyof AllEvents>(event: E, listener: (payload: AllEvents[E]) => void) => () => void) | undefined = undefined;

  constructor(
    initial: number,
    // The curve constants of the setting, computed once per setting rather than on every move.
    private settingCurve: Curve,
    private readonly loop: Loop,
    private readonly reducedMotion: ReducedMotionBehavior,
    private readonly givenRestDistance: number | undefined,
    private readonly givenRestSpeed: number | undefined,
  ) {
    this[watchers] = undefined;
    this.goal = this.restAt = this.sampledValue = initial;
    this.curve = settingCurve;
  }

  get value() {
    this.sample(this.loop.time());
    return this.sampledValue;
  }
  get velocity() {
    this.sample(this.loop.time());
    return this.sampledVelocity;
  }
  get target() {
    return this.restAt;
  }

  get atRest() {
    return !this.moving;
  }
  get setTarget() {
    return (this.boundSetTarget ??= (target, options) => this.doSetTarget(target, options));
  }
  get coast() {
    return (this.boundCoast ??= (options) => this.doCoast(options));
  }
  get jump() {
    return (this.boundJump ??= (value) => this.doJump(value));
  }
  get setSetting() {
    return (this.boundSetSetting ??= (setting) => this.doSetSetting(setting));
  }
  get shift() {
    return (this.boundShift ??= (delta) => this.doShift(delta));
  }
  get on() {
    return (this.boundOn ??= (event, listener) => subscribe((this.listenerSets ??= {}), event, listener));
  }

  /** {@link Spring.setTarget}. */
  private doSetTarget(next: number, { velocity }: SetTargetOptions = {}): Promise<SpringResult> {
    checkFinite(next, 'Target given to setTarget()');
    if (velocity !== undefined) checkFinite(velocity, 'velocity given to setTarget()');
    if (this.reduced('instant')) return this.doInstantly(next, next);
    const previousTarget = this.restAt;
    this.restart(next, velocity);
    this.capVelocity();
    this.settleSpring();
    return this.begin(previousTarget);
  }

  /** {@link Spring.coast}. */
  private doCoast({ velocity, deceleration, bounds = {} }: CoastOptions = {}): Promise<SpringResult> {
    checkFinite(velocity ?? 0, 'velocity given to coast()');
    this.sample(this.loop.time());
    const x = this.sampledValue;
    const v = velocity ?? this.sampledVelocity;
    // One that starts beyond a bound springs back to it at once.
    const within = clamp(x, bounds);
    if (within !== x) return this.doSetTarget(within, { velocity: v });
    // Glides as `projection()` says: on `sticky` in Reduced motion, unless this Spring keeps
    // its motion.
    const r = decelerationRate(deceleration, this.reducedMotion !== 'keep' && isReducedMotion());
    const to = x + v / r;
    // Where it comes to Rest: at the bound it would cross, or at its Projection.
    const end = clamp(to, bounds);
    if (this.reduced('instant')) return this.doInstantly(end, v === 0 ? undefined : end);
    const previousTarget = this.restAt;
    this.restart(to, v);
    this.rate = r;
    this.restAt = end;
    // It reaches the bound when d0·e^(-rate·t) = end - to.
    if (end !== to) this.crossAt = this.t0 + (1000 * Math.log(this.d0 / (end - to))) / r;
    this.settleWithin(Math.abs(this.d0));
    return this.begin(previousTarget);
  }

  /** {@link Spring.jump}. */
  private doJump(value: number) {
    checkFinite(value, 'value given to jump()');
    rethrow(this.place(value));
  }

  /** A move with no motion, to `value`: a Jump there, for a Spring sent to `target` (see {@link UntoldEvents}). */
  private doInstantly(value: number, target: number | undefined): Promise<SpringResult> {
    const failure = this.place(value);
    this.emit(ended, target);
    rethrow(failure);
    return Promise.resolve({ finished: true });
  }

  /** Jumps to `value`, and returns the first failure of its listeners, as `emit` does. */
  private place(value: number) {
    const wasMoving = this.moving;
    const changed = wasMoving || value !== this.goal;
    this.restAt = this.goal = value;
    this.d0 = this.v0 = 0;
    // At Rest from now on; the loop drops this spring on its next frame.
    this.moving = false;
    this.unsample();
    this.takePending()?.({ finished: false });
    if (changed) this.emit(jumped, undefined);
    // Both fire, whatever their listeners throw; then the caller gets the first error.
    const failure = changed ? this.placed(value) : undefined;
    const restFailure = wasMoving ? this.emit('rest', undefined) : undefined;
    return failure ?? restFailure;
  }

  /** {@link Spring.setSetting}. */
  private doSetSetting(next: SpringSetting) {
    // Not a new move: the Target and the move's Rest thresholds stay as they are. A Coast
    // keeps gliding, and uses the new setting only for a spring move at its bound.
    this.settingCurve = curveFor(toPhysics(next));
    if (this.rate) return;
    this.restart(this.goal);
    this.capVelocity();
  }

  /** {@link Spring.shift}. */
  private doShift(delta: number) {
    checkFinite(delta, 'delta given to shift()');
    this.goal += delta;
    this.restAt += delta;
    this.unsample();
    this.emit(shifted, delta);
    // A moving Spring reports its new position on the next frame, as usual.
    if (!this.moving && delta !== 0) rethrow(this.placed(this.goal));
  }

  /** The loop's job: this object itself, so moving adds no closure. */
  step(time: number): boolean {
    // A Jump already brought it to Rest since the last frame.
    if (!this.moving) return false;
    this.sample(time);
    let arrived: typeof this.pending;
    const value = this.sampledValue;
    const velocity = this.sampledVelocity;
    if (Math.abs(value - this.goal) < this.restDistance && Math.abs(velocity) < this.restSpeed) {
      this.moving = false;
      // A Coast that settles just short of its bound rests at the bound.
      this.goal = this.restAt;
      this.unsample();
      // Taken before any listener runs, so a listener's new Target gets a promise of its own.
      arrived = this.takePending();
    }
    // Tells draw(), onFrame() and derive(), which don't listen for `change`.
    moved(this, this.loop);
    // Most Springs are only drawn: with no listener, no payload is made.
    if (this.listenerSets) {
      // At Rest, the sample is exactly the Target with zero velocity.
      // A listener's error waits for the end of the frame, so this step and the frame complete.
      this.loop.fail(this.emit('change', this.moving ? { value, velocity } : { value: this.goal, velocity: 0 }));
      if (!this.moving) this.loop.fail(this.emit('rest', undefined));
    }
    arrived?.({ finished: true });
    return this.moving;
  }

  /** Brings the kept Sample up to `time`, solving the curve only if it is not already there. */
  private sample(time: number) {
    if (time === this.sampledAt) return;
    this.sampledAt = time;
    if (!this.moving) {
      this.sampledValue = this.goal;
      this.sampledVelocity = 0;
      return;
    }
    if (time >= this.crossAt) {
      // The Coast crossed its bound: from that instant, a spring move toward the bound.
      // It starts exactly on the bound, where the Coast's speed is its rate times what is left.
      this.v0 = this.rate * (this.goal - this.restAt);
      this.d0 = 0;
      this.goal = this.restAt;
      this.t0 = this.crossAt;
      this.rate = 0;
      this.crossAt = Infinity;
      this.curve = this.curveNow();
      this.capVelocity();
      this.settleSpring();
    }
    const t = Math.max(0, time - this.t0) / 1000;
    if (this.rate) {
      const d = this.d0 * Math.exp(-this.rate * t);
      this.sampledValue = this.goal + d;
      this.sampledVelocity = -this.rate * d;
      return;
    }
    const { position, velocity } = solveCurve(this.curve, this.d0, this.v0, t);
    this.sampledValue = this.goal + position;
    this.sampledVelocity = velocity;
  }

  /** Forgets the kept Sample, so the next read solves the current curve. */
  private unsample() {
    this.sampledAt = NaN;
  }

  /**
   * Starts a new curve from where the Spring is now, toward `to`, under the physics of the
   * current setting: from the current velocity, or from `velocity` if given.
   */
  private restart(to: number, velocity?: number) {
    const time = this.loop.time();
    this.sample(time);
    this.curve = this.curveNow();
    this.d0 = this.sampledValue - to;
    this.v0 = velocity ?? this.sampledVelocity;
    this.t0 = time;
    this.restAt = this.goal = to;
    this.rate = 0;
    this.crossAt = Infinity;
    this.unsample();
  }

  /**
   * Begins the move just set up, after the Spring was moving toward `previousTarget`: the
   * events, and the promise of its end (see {@link Spring.setTarget}).
   */
  private begin(previousTarget: number) {
    this.takePending()?.({ finished: false });
    let resolve!: (result: SpringResult) => void;
    const result = new Promise<SpringResult>((r) => (resolve = r));
    // Pending before any listener runs, so a listener's own Retarget interrupts it.
    this.pending = resolve;
    if (this.moving) {
      if (this.listenerSets) rethrow(this.emit('retarget', { previousTarget, target: this.restAt }));
    } else if (this.d0 !== 0 || this.v0 !== 0) {
      this.moving = true;
      this.loop.start(this);
      rethrow(this.emit('start', undefined));
    } else {
      this.pending = undefined;
      // Only a Coast has a rate, and with nowhere to move it had no velocity.
      this.emit(ended, this.rate ? undefined : this.restAt);
      resolve({ finished: true });
    }
    return result;
  }

  /** Hands back the pending promise's resolver, leaving none pending. */
  private takePending() {
    const resolve = this.pending;
    this.pending = undefined;
    return resolve;
  }

  /** Whether Reduced motion is in effect with `behavior` as this Spring's choice. */
  private reduced(behavior: ReducedMotionBehavior) {
    return this.reducedMotion === behavior && isReducedMotion();
  }

  /** The curve constants to move with under the setting: the `snappy` Preset's in Reduced motion. */
  private curveNow() {
    return this.reduced('snappy') ? SNAPPY : this.settingCurve;
  }

  /**
   * In Reduced motion, caps the starting velocity of the spring move just set up, so that it
   * never passes its Target. The `snappy` Preset is critically damped: it passes the Target only
   * when it starts toward it faster than ω0 × the distance left. Velocity away is kept.
   */
  private capVelocity() {
    if (this.curve !== SNAPPY) return;
    const cap = -SNAPPY.w0 * this.d0;
    if (this.d0 > 0) this.v0 = Math.max(this.v0, cap);
    else if (this.d0 < 0) this.v0 = Math.min(this.v0, cap);
    // At the Target, any velocity would carry it past.
    else this.v0 = 0;
  }

  /** Sets the Rest thresholds of a move that travels `travel`. */
  private settleWithin(travel: number) {
    this.restDistance = this.givenRestDistance ?? Math.max(REST_MIN, REST_FRACTION * travel);
    this.restSpeed = this.givenRestSpeed ?? REST_SPEED_RATIO * this.restDistance;
  }

  /**
   * Sets the Rest thresholds of a spring move from how far it travels: the distance to the
   * Target, plus how far its velocity alone would carry it (velocity over the undamped angular
   * frequency).
   */
  private settleSpring() {
    this.settleWithin(Math.abs(this.d0) + Math.abs(this.v0) / this.curve.w0);
  }

  /**
   * Tells listeners a Spring at Rest moved with no motion (a Jump or a Shift). It reads the time
   * first, as any reading does: a listener may start a frame job (a draw), after which the loop
   * holds its time until the next frame, so a Target set right after would otherwise start from
   * the last frame's time, however long ago, and leap ahead on the next frame. Returns the
   * first failure, as `emit` does.
   */
  private placed(value: number) {
    this.loop.time();
    moved(this, this.loop);
    return this.emit('change', { value, velocity: 0 });
  }

  /** Calls the listeners of `event`, all of them, and returns the first failure, if any. */
  private emit<E extends keyof AllEvents>(event: E, payload: AllEvents[E]): Failure | undefined {
    return this.listenerSets && emitTo(this.listenerSets, event, payload);
  }
}

/**
 * Creates a Spring at Rest at `initial`. Throws a `RangeError` or `TypeError` for an initial value
 * that is not a finite number, an invalid setting or an invalid Rest threshold.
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
  checkFinite(initial, 'initial value');
  if (givenRestDistance !== undefined) checkPositive(givenRestDistance, 'restDistance');
  if (givenRestSpeed !== undefined) checkPositive(givenRestSpeed, 'restSpeed');
  return new SpringState(
    initial,
    curveFor(toPhysics(setting)),
    loopFor(scheduler),
    reducedMotion,
    givenRestDistance,
    givenRestSpeed,
  );
}
