---
'@buttery-ui/motion': minor
---

New entry point `@buttery-ui/motion/react`: `useSpring`, `useGroup`, `useDerive`, `useDraw` and `useReducedMotion`, and a `MotionProvider` that overrides Reduced motion for its subtree and can pass in a scheduler (such as a test scheduler for component tests). Hooks keep one instance for the component's life, Retarget when a render passes a new target, take a new setting mid-flight with no jump, and never re-render per frame. React is an optional peer dependency, used by this entry only.

In the core, `spring()` and `group()` take a `reducedMotionSetting` option to follow a Reduced motion setting of their own instead of the engine one, and `isReducedMotion()` can read a given setting.
