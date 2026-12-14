---
'@buttery-ui/motion': minor
---

Springs are configurable by feel. `spring(initial, setting?, options?)` now takes any `SpringSetting`: a Preset name (`'snappy'`, `'smooth'`, `'bouncy'`, `'gentle'`), `{ duration, bounce }` (duration in seconds, bounce between -1 and 1), or `{ stiffness, damping, mass }`. The setting is optional and defaults to `'smooth'`, and `setSetting()` accepts the same three forms. `presets` lists the Presets in duration/bounce terms, `toPhysics()` converts any setting to raw physics, and `describeSetting()` converts any setting to its equivalent duration and bounce; the two round-trip exactly.

Rest is now relative to each move by default: a Spring may come to Rest within 1/1000 of the distance it travels (counting the momentum it starts with), with a tiny absolute minimum, so pixel and 0→1 Springs both stop when they visibly stop. The new `restDistance` and `restSpeed` options override the thresholds.
