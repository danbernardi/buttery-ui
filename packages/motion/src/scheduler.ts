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
  /** Runs one frame, `duration` milliseconds (default: the frame duration) after the last one. */
  frame(duration?: number): void;
  /** Runs frames of the frame duration until `ms` milliseconds of virtual time have passed. */
  advance(ms: number): void;
}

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
    for (const callback of callbacks) callback(time);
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

/** Something the loop advances once per frame. Returns false once it no longer needs frames. */
export type Job = (time: number) => boolean;

/** The shared frame loop of one scheduler (internal). */
export interface Loop {
  /** The time every reading should use: the current frame's time while anything moves. */
  time(): number;
  /** Runs `job` every frame until it returns false. */
  start(job: Job): void;
}

const loops = /* @__PURE__ */ new WeakMap<Scheduler, Loop>();

/** Returns the one shared loop of `scheduler`, creating it on first use. */
export function loopFor(scheduler: Scheduler): Loop {
  let loop = loops.get(scheduler);
  if (!loop) loops.set(scheduler, (loop = createLoop(scheduler)));
  return loop;
}

function createLoop(scheduler: Scheduler): Loop {
  const jobs = new Set<Job>();
  let frameTime = -Infinity;
  let requested = false;

  const tick = (time: number) => {
    // A frame's timestamp (its vsync) can be earlier than a clock reading taken by an input
    // handler just before it, when that handler started motion from Rest. Clamping keeps loop
    // time from running backwards; it loses no motion, because a Spring's curve starts at the
    // time its Target was set, so a frame stamped before that moment rightly draws the start
    // position, and the next frame advances by the full time since the Target was set.
    frameTime = Math.max(frameTime, time);
    // A job started during the frame (a draw told by a Spring that it moved) runs in this same
    // frame, so only what is left afterwards asks for the next one.
    try {
      for (const job of jobs) if (!job(frameTime)) jobs.delete(job);
    } finally {
      requested = false;
      if (jobs.size) request();
    }
  };

  const request = () => {
    if (!requested) {
      requested = true;
      scheduler.requestFrame(tick);
    }
  };

  return {
    time() {
      // While idle, time is read from the clock; while running, it stays at the last frame's
      // time, so every reading between two frames agrees with what was last drawn. A Target set
      // between frames (e.g. from an input handler) therefore starts from the last frame drawn,
      // and the next frame advances it by the whole frame interval: no frame of motion is lost.
      if (!jobs.size) frameTime = Math.max(frameTime, scheduler.now());
      return frameTime;
    },
    start(job) {
      jobs.add(job);
      request();
    },
  };
}
