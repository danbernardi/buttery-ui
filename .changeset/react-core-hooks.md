---
'@buttery-ui/motion': minor
---

New entry point `@buttery-ui/motion/react`: `useSpring`, `useGroup`, `useDerive`, `useDraw` and `useReducedMotion`, and a `MotionProvider`, mounted once at the app root, that sets the engine-wide Reduced motion setting from React state (restoring `'system'` on unmount) and can pass in a scheduler for its subtree (such as a test scheduler for component tests). Hooks keep one instance for the component's life, Retarget when a render passes a new target, take a new setting mid-flight with no jump, and never re-render per frame. React is an optional peer dependency, used by this entry only.
