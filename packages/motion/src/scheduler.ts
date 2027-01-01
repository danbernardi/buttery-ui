import { rethrow, type Failure } from './listeners.js';

/**
 * Where frames and time come from. Every Spring runs on one shared frame loop
 * per scheduler, and every reading within a frame uses that frame's timestamp.
 */
export interface Scheduler {
  /** Calls `callback` once, on the next frame, with that frame's timestamp in milliseconds. */
  requestFrame(callback: (time: number) => void): void;
  /** The current time in milliseconds, on the same clock as frame timestamps. */
  now(): number;
}

// The core compiles without the DOM lib; these are the only browser globals it uses.
declare const requestAnimationFrame: (callback: (time: number) => void) => number;
declare const performance: { now(): number };

/**
 * The default scheduler: the browser's animation frame and its timestamp.
 *
 * Browser globals are only touched when a frame is requested, never at import,
 * so importing the package is safe in server rendering.
 */
export const animationFrameScheduler: Scheduler = {
  requestFrame: (callback) => {
    requestAnimationFrame(callback);
  },
  now: () => performance.now(),
};

/** A {@link Scheduler} that only moves when advanced by hand, in virtual time. */
export interface TestScheduler extends Scheduler {
  /** The current virtual time in milliseconds. */
  readonly time: number;
  /** How many callbacks are waiting for the next frame. 0 means nothing is animating. */
  readonly pendingFrames: number;
  /**
   * Runs one frame, `duration` milliseconds (default: the frame duration) after the last one.
   * If a callback throws, the rest of the frame still runs, then `frame()` throws the first
   * error, so a broken `draw()` or listener fails your test.
   */
  frame(duration?: number): void;
  /**
   * Runs frames of the frame duration until `ms` milliseconds of virtual time have passed, or
   * until a frame throws (see {@link TestScheduler.frame}).
   */
  advance(ms: number): void;
}

/** Options for {@link createTestScheduler}. */
export interface TestSchedulerOptions {
  /** Milliseconds between frames. Defaults to 1000 / 60. */
  frameDuration?: number;
  /** Virtual time at creation, in milliseconds. Defaults to 0. */
  startTime?: number;
}

/**
 * Creates a scheduler for tests: no real time passes, and frames run only
 * when you call `frame()` or `advance()`.
 *
 * @example
 * const scheduler = createTestScheduler();
 * const x = spring(0, setting, { scheduler });
 * x.setTarget(100);
 * scheduler.advance(1000);
 */
export function createTestScheduler({ frameDuration = 1000 / 60, startTime = 0 }: TestSchedulerOptions = {}): TestScheduler {
  let time = startTime;
  let queue: ((time: number) => void)[] = [];

  const frame = (duration = frameDuration) => {
    time += duration;
    const callbacks = queue;
    queue = [];
    let failure: Failure | undefined;
    for (const callback of callbacks) {
      try {
        callback(time);
      } catch (error) {
        failure ??= { error };
      }
    }
    rethrow(failure);
  };

  return {
    requestFrame: (callback) => {
      queue.push(callback);
    },
    now: () => time,
    get time() {
      return time;
    },
    get pendingFrames() {
      return queue.length;
    },
    frame,
    advance(ms) {
      const end = time + ms;
      while (end - time > 1e-9) frame(Math.min(frameDuration, end - time));
    },
  };
}

/**
 * Control over the engine time of one scheduler, shared by every Spring that runs on it.
 * Get it with {@link timeControl}.
 */
export interface TimeControl {
  /**
   * The Time scale: how fast engine time passes relative to real time. 1 is real time,
   * 0.25 is four times slower, 2 is twice as fast. Changing it mid-flight causes no jump.
   */
  timeScale: number;
  /** Whether engine time is paused. */
  readonly paused: boolean;
  /**
   * Freezes engine time: every Spring holds its position and velocity, and no frames are
   * requested. Targets set while paused take effect on {@link TimeControl.resume}.
   *
   * What moves a Spring while paused isn't drawn either, Jumps and drags included: its value
   * changes at once, and it is drawn on {@link TimeControl.resume} or {@link TimeControl.step}.
   * `step(0)` draws it without advancing time.
   */
  pause(): void;
  /** Lets engine time run again from where it was paused; the time spent paused is skipped. */
  resume(): void;
  /**
   * Pauses engine time if it is running, then advances it by one frame and runs that frame
   * right away, so motion can be inspected frame by frame. If a callback throws, the rest of
   * the frame still runs, then `step()` throws the first error.
   *
   * @param ms - The frame's length in real milliseconds, scaled by the Time scale like any
   *   other time. Defaults to one frame at 60 fps (1000 / 60).
   */
  step(ms?: number): void;
}

/**
 * Returns the {@link TimeControl} of `scheduler`: one per scheduler, controlling engine time
 * for every Spring on it, to slow motion down, pause it or step through it.
 *
 * @param scheduler - The scheduler whose time to control. Defaults to {@link animationFrameScheduler}.
 * @example
 * timeControl().timeScale = 0.25; // every Spring now moves four times slower
 */
export function timeControl(scheduler: Scheduler = animationFrameScheduler): TimeControl {
  return loopFor(scheduler);
}

/** Something the loop advances once per frame (internal): a Spring. */
export interface Job {
  /**
   * Advances it to `time`. Returns false once it no longer needs frames. It never throws: it
   * gives an error from a listener to {@link Loop.fail}.
   */
  step(time: number): boolean;
}

/**
 * A `draw()` or `onFrame()` job (internal): run once in a frame in which one of its sources
 * moved, after the Springs. `queued` belongs to the loop: true while it waits to run.
 */
export interface Redraw {
  queued: boolean;
  run(): void;
}

/** The shared frame loop of one scheduler (internal). */
export interface Loop {
  /** The time every reading should use: the current frame's time while anything moves. */
  time(): number;
  /**
   * The time the frame being run started from, which is the time of the frame before it, or of
   * the reading that started motion since. Outside a frame, the same as {@link Loop.time}.
   */
  frameStart(): number;
  /** Steps `job` every frame until its `step` returns false. */
  start(job: Job): void;
  /** Runs `job` once, in this frame if one is running (after the Springs), else in the next. */
  redraw(job: Redraw): void;
  /** Takes the failure of a job's listener, if any: the frame throws the first once it is done. */
  fail(failure: Failure | undefined): void;
}

const loops = /* @__PURE__ */ new WeakMap<Scheduler, Loop & TimeControl>();

/** Returns the one shared loop of `scheduler`, creating it on first use. */
export function loopFor(scheduler: Scheduler): Loop & TimeControl {
  let loop = loops.get(scheduler);
  if (!loop) loops.set(scheduler, (loop = createLoop(scheduler)));
  return loop;
}

function createLoop(scheduler: Scheduler): Loop & TimeControl {
  // Springs, which run every frame until they return false.
  const jobs = new Set<Job>();
  // The draws to run this frame, in the order they were told: a list rebuilt every frame
  // rather than kept in `jobs`, so the Set holding every Spring is not emptied and refilled by
  // every draw every frame, and every draw runs after the Springs that moved it.
  const draws: Redraw[] = [];
  // The first failure of the current pass.
  let failure: Failure | undefined;
  // Engine time, which every reading uses: clock time passed, times the Time scale, added up
  // reading by reading. Adding it up (rather than scaling the clock) keeps it continuous when
  // the Time scale changes mid-flight, so no Spring jumps.
  let frameTime = 0;
  // Engine time before the frame being run; undefined outside a frame.
  let startedAt: number | undefined;
  // The latest clock time seen; undefined before the first reading.
  let clock: number | undefined;
  let scale = 1;
  let paused = false;
  // Whether a frame has been asked for and has not arrived yet.
  let requested = false;

  const sync = (time: number) => {
    // A frame's timestamp (its vsync) can be earlier than a clock reading taken by an input
    // handler just before it, when that handler started motion from Rest. Ignoring the earlier
    // time keeps loop time from running backwards; it loses no motion, because a Spring's curve
    // starts at the time its Target was set, so a frame stamped before that moment rightly draws
    // the start position, and the next frame advances by the full time since the Target was set.
    clock ??= time;
    if (time > clock) {
      frameTime += (time - clock) * scale;
      clock = time;
    }
  };

  // Whether anything waits for a frame: a Spring that moves, or a draw to run.
  const busy = () => jobs.size > 0 || draws.length > 0;

  // Runs every Spring once at engine time, then every draw told by one of them that it moved.
  // A draw told meanwhile (by another draw's Jump) runs in this same pass. Everything runs,
  // whatever throws; then the first error is thrown. A draw that threw is not retried: it
  // leaves the queue like any other, until a source next moves.
  const run = () => {
    for (const job of jobs) if (!job.step(frameTime)) jobs.delete(job);
    for (const draw of draws) {
      try {
        draw.run();
      } catch (error) {
        failure ??= { error };
      }
      // Cleared only once it ran, so a draw that moves its own source doesn't run twice.
      draw.queued = false;
    }
    draws.length = 0;
    const first = failure;
    failure = undefined;
    rethrow(first);
  };

  const tick = (time: number) => {
    try {
      // A frame requested before a pause still arrives; it runs nothing and asks for no more.
      if (!paused) {
        startedAt = frameTime;
        sync(time);
        run();
      }
    } finally {
      // Only the frame clears `requested`, so at most one frame is ever pending: a step in
      // between does not ask for another. Only what is left asks for the next one, even if a
      // callback threw.
      requested = false;
      startedAt = undefined;
      if (busy()) request();
    }
  };

  const request = () => {
    if (!requested && !paused) {
      requested = true;
      scheduler.requestFrame(tick);
    }
  };

  const time = () => {
    // While nothing needs frames, time is read from the clock; while anything runs, it stays at the last frame's
    // time, so every reading between two frames agrees with what was last drawn. A Target set
    // between frames (e.g. from an input handler) therefore starts from the last frame drawn,
    // and the next frame advances it by the whole frame interval: no frame of motion is lost.
    if (!busy()) sync(scheduler.now());
    return frameTime;
  };

  return {
    time,
    frameStart: () => startedAt ?? time(),
    start(job) {
      jobs.add(job);
      request();
    },
    redraw(job) {
      if (!job.queued) {
        job.queued = true;
        draws.push(job);
        request();
      }
    },
    fail(next) {
      failure ??= next;
    },
    get timeScale() {
      return scale;
    },
    set timeScale(next) {
      scale = next;
    },
    get paused() {
      return paused;
    },
    pause() {
      paused = true;
    },
    resume() {
      if (paused) {
        paused = false;
        // Time spent paused is skipped: engine time picks up from where it stopped.
        clock = scheduler.now();
        if (busy()) request();
      }
    },
    step(ms = 1000 / 60) {
      paused = true;
      startedAt = frameTime;
      frameTime += ms * scale;
      try {
        run();
      } finally {
        startedAt = undefined;
      }
    },
  };
}
