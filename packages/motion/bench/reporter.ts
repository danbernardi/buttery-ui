/**
 * A Vitest reporter for `pnpm motion:bench`. Once every scenario has run, it:
 * 1. keeps each scenario's fastest round and writes the run to `bench/results/latest.json`;
 * 2. also writes it where `BENCH_SAVE` says (`pnpm motion:bench:baseline` points it at the baseline);
 * 3. prints its change against `BENCH_AGAINST` (default: the committed baseline) as a Markdown
 *    table for the PR description.
 *
 * Relative paths in `BENCH_SAVE` and `BENCH_AGAINST` resolve from where pnpm was run.
 * `BENCH_MACHINE` overrides the machine label (default: the CPU, OS version and power source).
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { dirname, resolve } from 'node:path';
import type { Reporter, TestModule } from 'vitest/node';
import { bestOf, compare, formatChanges, type BenchRun, type ScenarioResult } from './compare.js';
import { BASELINE_PATH, LATEST_PATH, NOISE_BAND_PCT } from './paths.js';

const fromCaller = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

const sh = (command: string) => {
  try {
    return execSync(command, { cwd: dirname(BASELINE_PATH), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

/** The checkout measured: `branch@sha`, plus `+dirty` if the engine source has uncommitted changes. */
function engineLabel() {
  const branch = sh('git rev-parse --abbrev-ref HEAD') || 'unknown';
  const sha = sh('git rev-parse --short HEAD') || 'unknown';
  const dirty = sh('git status --porcelain -- ../src') !== '';
  return `${branch}@${sha}${dirty ? '+dirty' : ''}`;
}

function machineLabel() {
  if (process.env.BENCH_MACHINE) return process.env.BENCH_MACHINE;
  const cpu = cpus()[0]?.model ?? 'unknown CPU';
  if (platform() !== 'darwin') return `${cpu}, ${platform()} ${release()}`;
  const power = /'(.+?)'/.exec(sh('pmset -g batt'))?.[1];
  return [cpu, `macOS ${sh('sw_vers -productVersion')}`, power].filter(Boolean).join(', ');
}

function write(path: string, run: BenchRun) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(run, null, 2)}\n`);
}

export default class BenchReporter implements Reporter {
  onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
    const rounds: Record<string, ScenarioResult[]> = {};
    for (const module of testModules) {
      for (const testCase of module.children.allTests()) {
        const round = testCase.meta().motionBench;
        if (round) {
          const { id, ...result } = round;
          (rounds[id] ??= []).push(result);
        }
      }
    }
    const ids = Object.keys(rounds).sort();
    if (!ids.length) return;

    const run: BenchRun = {
      engine: engineLabel(),
      machine: machineLabel(),
      node: process.version,
      createdAt: new Date().toISOString(),
      scenarios: Object.fromEntries(ids.map((id) => [id, bestOf(rounds[id])])),
    };
    // Read before saving: refreshing the baseline still prints the change against the old one.
    const againstPath = process.env.BENCH_AGAINST ? fromCaller(process.env.BENCH_AGAINST) : BASELINE_PATH;
    const against = existsSync(againstPath) ? (JSON.parse(readFileSync(againstPath, 'utf8')) as BenchRun) : undefined;

    write(LATEST_PATH, run);
    const out = ['', `Wrote ${LATEST_PATH}.`];
    if (process.env.BENCH_SAVE) {
      write(fromCaller(process.env.BENCH_SAVE), run);
      out.push(`Saved this run to ${fromCaller(process.env.BENCH_SAVE)}.`);
    }
    if (against) {
      out.push(`Compared with ${againstPath}:`, '', formatChanges(compare(against, run, NOISE_BAND_PCT), against, run, NOISE_BAND_PCT));
    } else {
      out.push(`No run to compare against at ${againstPath}.`);
    }
    console.log(`${out.join('\n')}\n`);
  }
}
