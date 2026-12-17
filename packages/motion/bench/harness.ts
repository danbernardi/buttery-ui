/**
 * Defines one benchmark scenario's tests. Each scenario lives in its own file under
 * `bench/scenarios/`, which Vitest runs in a fresh process: the engine's optimized code then
 * depends only on that scenario, not on whichever scenarios ran before it.
 */
import { expect, test } from 'vitest';
import type { ScenarioResult } from './compare.js';

/** Element counts every scenario runs at: 8k against 1k shows cost growing faster than the count. */
export const SIZES = [1000, 8000] as const;

/** How many times every scenario is timed at each size; its result is the fastest round. */
const ROUNDS = 5;
/** Timing per round, in milliseconds (tinybench always times at least 64 iterations). */
const TIME_MS = 500;
const WARMUP_MS = 200;

/** A scenario built at one size. */
export interface Built {
  /** Runs one frame: what the benchmark times. */
  step: () => void;
  /** Checked after timing: a scenario whose Springs came to Rest timed empty frames. */
  isMoving: () => boolean;
}

export interface Scenario {
  /** Short, stable name: results and the baseline are keyed by `${name}/${size}`, e.g. `draw/1k`. */
  name: string;
  /** Builds the scenario with `n` elements on its own test scheduler. */
  setup: (n: number) => Built;
}

/** One round's result, as the reporter receives it. */
export interface RoundResult extends ScenarioResult {
  id: string;
}

declare module 'vitest' {
  interface TaskMeta {
    motionBench?: RoundResult;
  }
}

// The step being timed. Vitest keeps every benchmarked function until the run ends, so the
// benchmark times this wrapper and drops the scenario after its round: otherwise every round's
// elements stay alive, and later rounds run on a bigger heap.
const noop = () => {};
let step = noop;
const timed = () => step();

/** Registers `scenario`'s tests: every size, {@link ROUNDS} times, interleaved. */
export function benchScenario(scenario: Scenario) {
  for (let round = 1; round <= ROUNDS; round++) {
    for (const n of SIZES) {
      const id = `${scenario.name}/${n / 1000}k`;
      test(`${id} (round ${round})`, async ({ bench, task }) => {
        // A full GC first (with --expose-gc), so no round pays for the garbage of the one before.
        (globalThis as { gc?: () => void }).gc?.();
        const built = scenario.setup(n);
        step = built.step;
        const result = await bench(id, timed).run({ time: TIME_MS, warmupTime: WARMUP_MS });
        step = noop;
        expect(built.isMoving(), `${id} came to Rest while timed: it timed empty frames`).toBe(true);
        task.meta.motionBench = {
          id,
          medianMs: result.latency.p50,
          rmePct: result.latency.rme,
          samples: result.latency.samplesCount,
        };
      });
    }
  }
}
