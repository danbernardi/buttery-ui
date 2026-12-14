---
'@buttery-ui/motion': minor
---

Add `derive(sources, fn)`: a Derived value computed from the `value` and `velocity` of named sources (Springs, other Derived values, any `Source`). It is recomputed lazily, at most once per frame in which a source moved, and never while they are still. Its `velocity` is the rate its value changed over the last frame, 0 while every source is still. Pass it to `draw`, `onFrame` or another `derive` like a Spring; `dispose()` releases it when its sources outlive it.

Add two Effects built on it, each a few lines long so they read as examples:

- `stretch(source, { max, speed })`: two scales, `along` and `across` the motion, whose product is always 1, so a moving element stretches without changing volume.
- `tilt(source, { max, speed })`: an angle in degrees that leans with the source's velocity.

Both are neutral at Rest (`1`/`1` and `0`). The core size limit is raised from 1.8 kB to 2.1 kB.
