import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Plain Node, no DOM globals: the core must import and run without a browser.
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
