---
'@buttery-ui/motion': minor
---

Add `spring(initial, setting, options?)`: a number that moves toward its Target with closed-form damped spring physics (`PhysicsSetting`: `stiffness`, `damping`, optional `mass`). Springs support setting a Target (a moving Spring Retargets from its current position and velocity, optionally with a handed-off velocity), Jump, and reading `value`, `velocity` and `target`. All Springs of a scheduler share one frame loop, and Springs at Rest leave it. The scheduler is injectable: `animationFrameScheduler` by default, `createTestScheduler()` for virtual time in tests.
