import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { pointerCommands } from './test/pointer-commands.js';

const full = { statements: 100, branches: 100, functions: 100, lines: 100 };

// Real-browser tests (Chromium, through Playwright), for what jsdom can't do: layout, pointer
// capture and real pointer events. Time is still virtual: every test uses the test scheduler.
export default defineConfig({
  test: {
    include: ['src/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
      commands: pointerCommands,
    },
    coverage: {
      provider: 'v8',
      include: [
        'src/gestures/gesture.ts',
        'src/gestures/velocity.ts',
        'src/gestures/draggable.ts',
        'src/layout/auto-size.ts',
        'src/layout/layout.ts',
        'src/react/use-layout.ts',
      ],
      exclude: ['src/**/*.test.ts'],
      reporter: ['text'],
      // gesture(), draggable(), autoSize(), layout() and useLayout() are tested in the real browser only, and fully.
      thresholds: {
        'src/gestures/gesture.ts': full,
        'src/gestures/velocity.ts': full,
        'src/gestures/draggable.ts': full,
        'src/layout/auto-size.ts': full,
        'src/layout/layout.ts': full,
        'src/react/use-layout.ts': full,
      },
    },
  },
});
