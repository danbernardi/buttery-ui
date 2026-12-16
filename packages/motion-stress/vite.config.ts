import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));

const git = (args: string) => {
  try {
    return execSync(`git ${args}`, { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const motion = JSON.parse(readFileSync(new URL('../motion/package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Which code a measurement came from, fixed at build time: every result is tagged with it, so
 * runs from different branches can be told apart and compared. `dirty` means the motion package
 * had uncommitted changes, so the SHA alone does not identify the code measured.
 */
const build = {
  branch: git('rev-parse --abbrev-ref HEAD') || 'unknown',
  sha: git('rev-parse --short HEAD') || 'unknown',
  dirty: git('status --porcelain -- ../motion/src') !== '',
  motionVersion: motion.version,
};

export default defineConfig({
  define: { __BUILD__: JSON.stringify(build) },
  // A fixed port, apart from Vite's and Storybook's defaults, so results in localStorage stay put.
  server: { port: 4310, strictPort: true },
  preview: { port: 4310, strictPort: true },
});
