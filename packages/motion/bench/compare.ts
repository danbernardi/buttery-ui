/**
 * Comparing two benchmark runs: what `pnpm motion:bench` prints after it runs.
 */

/** One scenario's result: the median time of one frame (or one storm step), in milliseconds. */
export interface ScenarioResult {
  medianMs: number;
  /** Relative margin of error of the mean, in percent, as tinybench reports it. */
  rmePct: number;
  /** How many timed iterations the median comes from. */
  samples: number;
}

/** One full run of the benchmark, as written to a results file or the committed baseline. */
export interface BenchRun {
  /** What was measured: a branch and commit, or a free-text label. */
  engine: string;
  /** The machine and power source the run was on. Only compare runs from the same machine. */
  machine: string;
  /** The Node version (`process.version`). */
  node: string;
  createdAt: string;
  scenarios: Record<string, ScenarioResult>;
}

/**
 * Combines several timed rounds of one scenario into its result: the fastest round, since noise
 * (another process, a GC pause, a CPU not yet ramped up) only ever adds time.
 */
export function bestOf(rounds: ScenarioResult[]): ScenarioResult {
  const best = rounds.reduce((a, b) => (b.medianMs < a.medianMs ? b : a));
  return { ...best, samples: rounds.reduce((sum, round) => sum + round.samples, 0) };
}

/** How a scenario changed, against the noise band. */
export type Verdict = 'faster' | 'slower' | 'within noise' | 'new' | 'missing';

/** One scenario's change from one run to another. */
export interface ScenarioChange {
  scenario: string;
  /** Undefined for a scenario the earlier run doesn't have. */
  beforeMs: number | undefined;
  /** Undefined for a scenario the later run doesn't have. */
  afterMs: number | undefined;
  /** The change in percent: positive is slower. Undefined unless both runs have the scenario. */
  changePct: number | undefined;
  verdict: Verdict;
}

/**
 * Compares every scenario of two runs. A change of more than `noiseBandPct` percent either way
 * is called faster or slower; anything smaller is within noise.
 */
export function compare(before: BenchRun, after: BenchRun, noiseBandPct: number): ScenarioChange[] {
  const names = [...Object.keys(after.scenarios), ...Object.keys(before.scenarios).filter((name) => !(name in after.scenarios))];
  return names.map((scenario) => {
    const beforeMs = before.scenarios[scenario]?.medianMs;
    const afterMs = after.scenarios[scenario]?.medianMs;
    if (beforeMs === undefined) return { scenario, beforeMs, afterMs, changePct: undefined, verdict: 'new' };
    if (afterMs === undefined) return { scenario, beforeMs, afterMs, changePct: undefined, verdict: 'missing' };
    const changePct = (afterMs / beforeMs - 1) * 100;
    const verdict: Verdict = changePct > noiseBandPct ? 'slower' : changePct < -noiseBandPct ? 'faster' : 'within noise';
    return { scenario, beforeMs, afterMs, changePct, verdict };
  });
}

const micros = (ms: number | undefined) => (ms === undefined ? '–' : (ms * 1000).toFixed(1));
const percent = (pct: number | undefined) => (pct === undefined ? '–' : `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`);

/**
 * Prints the changes from {@link compare} as a Markdown table, ready to paste into a PR
 * description, under a header naming both runs.
 */
export function formatChanges(changes: ScenarioChange[], before: BenchRun, after: BenchRun, noiseBandPct: number): string {
  const header = [
    `Benchmark: ${after.engine} against ${before.engine} on ${after.machine}, Node ${after.node}.`,
    `Median time per frame; a change beyond ±${noiseBandPct}% is outside the noise band.`,
  ];
  if (before.machine !== after.machine) {
    header.push(`**Different machines** (before: ${before.machine}; after: ${after.machine}): these numbers are not comparable.`);
  }
  const rows = changes.map(
    ({ scenario, beforeMs, afterMs, changePct, verdict }) =>
      `| ${scenario} | ${micros(beforeMs)} | ${micros(afterMs)} | ${percent(changePct)} | ${verdict === 'slower' ? '**slower**' : verdict} |`,
  );
  return [...header, '', '| Scenario | Before (µs) | After (µs) | Change | Verdict |', '| --- | ---: | ---: | ---: | --- |', ...rows].join('\n');
}
