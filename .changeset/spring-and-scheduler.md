---
'@buttery-ui/motion': minor
---

Add `spring()` on one shared frame loop, with an injectable scheduler (`animationFrameScheduler` by default, `createTestScheduler()` for virtual time in tests). Springs support setting a Target (with an optional handed-off velocity), Jump, and reading value, velocity and target; Springs at Rest leave the frame loop. `createSpring` is removed: the solver is now internal.
