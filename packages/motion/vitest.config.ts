import { defineConfig } from 'vitest/config';

const full = { statements: 100, branches: 100, functions: 100, lines: 100 };

export default defineConfig({
  test: {
    // Plain Node, no DOM globals: the core must import and run without a browser.
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      reporter: ['text'],
      // The spring math, the frame loop and drawing are fully covered, and must stay so.
      thresholds: {
        'src/solver.ts': full,
        'src/scheduler.ts': full,
        'src/spring.ts': full,
        'src/source.ts': full,
        'src/listeners.ts': full,
        'src/draw.ts': full,
        'src/settings.ts': full,
        'src/group.ts': full,
        'src/derive.ts': full,
        'src/effects.ts': full,
        'src/reduced.ts': full,
        'src/deceleration.ts': full,
        'src/gestures/snap.ts': full,
        'src/gestures/rubber-band.ts': full,
      },
    },
  },
});
