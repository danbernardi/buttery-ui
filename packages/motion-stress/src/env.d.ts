/** Which code this page measures, fixed at build time by vite.config.ts. */
declare const __BUILD__: {
  branch: string;
  sha: string;
  /** Whether packages/motion/src had uncommitted changes. */
  dirty: boolean;
  motionVersion: string;
};
