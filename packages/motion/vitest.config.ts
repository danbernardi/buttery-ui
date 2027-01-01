import { defineConfig } from 'vitest/config';

const full = { statements: 100, branches: 100, functions: 100, lines: 100 };

export default defineConfig({
  test: {
    // Plain Node, no DOM globals: the core must import and run without a browser.
    environment: 'node',
    // bench/ holds the microbenchmark (`pnpm motion:bench`); only its comparison logic is tested.
    include: ['src/**/*.test.ts', 'bench/**/*.test.ts'],
    // gesture(), draggable(), autoSize(), layout() and useLayout() need real pointer events and layout: their tests run in the browser project
    // (vitest.browser.config.ts), which also measures their coverage.
    exclude: ['src/**/*.browser.test.ts'],
    // `pnpm motion:bench` only: never part of `pnpm motion:test` or CI.
    benchmark: { include: ['bench/**/*.bench.ts'] },
    // The benchmark measures the built engine as Node loads it, without the module runner's
    // overhead (see bench/engine.ts).
    server: { deps: { external: [/\/packages\/motion\/dist\//] } },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/gestures/gesture.ts',
        'src/gestures/velocity.ts',
        'src/gestures/draggable.ts',
        'src/layout/auto-size.ts',
        'src/layout/layout.ts',
        'src/react/use-layout.ts',
      ],
      reporter: ['text'],
      // The spring math, the frame loop and drawing are fully covered, and must stay so.
      thresholds: {
        'src/solver.ts': full,
        'src/scheduler.ts': full,
        'src/spring.ts': full,
        'src/source.ts': full,
        'src/listeners.ts': full,
        'src/bounds.ts': full,
        'src/checks.ts': full,
        'src/draw.ts': full,
        'src/settings.ts': full,
        'src/group.ts': full,
        'src/derive.ts': full,
        'src/effects.ts': full,
        'src/reduced.ts': full,
        'src/deceleration.ts': full,
        'src/react/hooks.ts': full,
        'src/react/internal.ts': full,
        'src/react/provider.ts': full,
        'src/react/use-presence.ts': full,
        'src/gestures/snap.ts': full,
        'src/gestures/rubber-band.ts': full,
      },
    },
  },
});
