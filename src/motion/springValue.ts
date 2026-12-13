import { createSpring, type SpringConfig, type SpringPrecision } from './spring';

type Listener = (value: number, velocity: number) => void;

/**
 * One shared requestAnimationFrame loop for every active spring.
 * Each job returns true while it still wants frames.
 */
const jobs = new Set<(now: number) => boolean>();
let frame = 0;

function tick(now: number) {
  for (const job of jobs) if (!job(now)) jobs.delete(job);
  frame = jobs.size ? requestAnimationFrame(tick) : 0;
}

function schedule(job: (now: number) => boolean) {
  jobs.add(job);
  if (!frame) frame = requestAnimationFrame(tick);
}

const now = () => performance.now();

/**
 * A spring-driven value that lives outside React. Subscribers are called once
 * per frame with position + velocity; write them straight to a style.
 */
export interface SpringValue {
  get(): number;
  getVelocity(): number;
  getTarget(): number;
  set(target: number, opts?: { velocity?: number }): void;
  jump(value: number): void;
  setConfig(config: SpringConfig): void;
  subscribe(listener: Listener): () => void;
}

export function springValue(
  initial: number,
  config: SpringConfig,
  precision?: SpringPrecision,
): SpringValue {
  const spring = createSpring(initial, config, precision);
  const listeners = new Set<Listener>();
  let running = false;

  const emit = (value: number, velocity: number) => {
    for (const l of listeners) l(value, velocity);
  };

  const step = (t: number) => {
    if (spring.isAtRest(t)) {
      running = false;
      emit(spring.target, 0);
      return false;
    }
    const s = spring.sample(t);
    emit(s.position, s.velocity);
    return true;
  };

  const start = () => {
    if (running) return;
    running = true;
    schedule(step);
  };

  return {
    get: () => spring.sample(now()).position,
    getVelocity: () => spring.sample(now()).velocity,
    getTarget: () => spring.target,
    set(target, opts) {
      spring.setTarget(target, now(), opts?.velocity);
      start();
    },
    jump(value) {
      spring.jump(value, now());
      emit(value, 0);
    },
    setConfig(next) {
      spring.setConfig(next, now());
    },
    subscribe(listener) {
      listeners.add(listener);
      const s = spring.sample(now());
      listener(s.position, s.velocity);
      return () => listeners.delete(listener);
    },
  };
}
