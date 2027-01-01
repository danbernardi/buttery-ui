/**
 * The engine the benchmark measures: the built `dist/`, as published, loaded by Node itself.
 *
 * Importing `src/` would go through Vitest's module runner, which turns every cross-module call
 * (such as spring.ts calling the solver) into a getter call: overhead the real engine doesn't
 * have. vitest.config.ts externalizes `dist/`, and the path is a variable so the typecheck
 * doesn't need a build. `pnpm motion:bench` builds first.
 */
import type * as Engine from '../src/index.js';

const dist = '../dist/index.js';

export const engine = (await import(/* @vite-ignore */ dist)) as typeof Engine;
