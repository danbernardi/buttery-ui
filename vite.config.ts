import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // The app and Storybook use the motion package from source (see "paths" in tsconfig.app.json),
    // so they need no build of it first. Imports still go through its public entry only.
    tsconfigPaths: true,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './tests/setup.js',
    // Workspace packages run their own Vitest setup (see packages/*/vitest.config.ts).
    exclude: [...configDefaults.exclude, 'packages/**'],
  },
})
