---
'@buttery-ui/motion': minor
---

Add the math behind gestures, as pure functions with one signature each.

- `projection(position, velocity, deceleration?)`: the Projection, where a Coast from `position` with `velocity` (units per second) comes to Rest. Velocity slows at a steady rate, as in native scroll views. `deceleration` is a Preset name or the fraction of velocity kept every millisecond; `decelerations` lists the Presets: `slippery` (0.998, the default), `firm` (0.99) and `sticky` (0.98). In Reduced motion it uses `sticky` (or the given rate, if stickier), so a flick travels a shorter distance. Both `projection` and `decelerations` are exported from the core entry, and again from `@buttery-ui/motion/gestures`. New types: `Deceleration`, `DecelerationName`.

A new entry point, `@buttery-ui/motion/gestures`, within a size budget of 1.9 kB, minified and brotlied, checked in CI:

- `selectSnapPoint(points, position, velocity, options?)`: the index of the Snap point nearest to the Projection. A flick faster than `flickVelocity` (500 units/s by default) that would land back on the Snap point it started nearest to advances one step in its direction instead, staying put at the ends. Snap points may be in any order. New type: `SnapOptions`.
- `rubberBand(value, bounds, range)`: a dragged value with resistance past `bounds`, as native scroll views do. It is unchanged within bounds, continuous at them, always moves the same way as the drag, and never goes `range` past a bound. A side left out of `bounds` is free. New type: `Bounds`.
