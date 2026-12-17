import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A change smaller than this, in percent, either way, is noise. Measured in LEDGER.md. */
export const NOISE_BAND_PCT = 10;

const here = dirname(fileURLToPath(import.meta.url));

/** The committed baseline: the engine as of the last perf change merged. */
export const BASELINE_PATH = resolve(here, 'baseline.json');

/** The latest run, written by every `pnpm motion:bench` (not committed). */
export const LATEST_PATH = resolve(here, 'results/latest.json');
