/**
 * @buttery-ui/motion/react: hooks that keep Springs, Groups, Derived values and draws alive
 * for a component's lifetime, Layout animation after every render (`useLayout`), Presence for
 * exit motion (`usePresence`), and a provider for Reduced motion and the scheduler.
 *
 * Hooks never re-render per frame: motion reaches the screen through `useDraw`, outside
 * React's render cycle. React is a peer dependency of this entry only.
 */
export { useDerive, useDraw, useGroup, useSpring } from './hooks.js';
export type { UseSpringOptions } from './hooks.js';
export { useLayout } from './use-layout.js';
export type { UseLayoutOptions } from './use-layout.js';
export { usePresence } from './use-presence.js';
export type { PresenceSpring } from './use-presence.js';
export { MotionProvider, useReducedMotion } from './provider.js';
export type { MotionProviderProps } from './provider.js';
