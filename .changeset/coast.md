---
'@buttery-ui/motion': minor
---

Add Coasts: `spring.coast({ velocity?, deceleration?, bounds? })` glides on the Spring's velocity (its current one by default) and slows at a steady rate, with no spring force, to Rest exactly at its Projection: the same point `projection()` gives, with the same deceleration Presets (`slippery` by default, `firm`, `sticky`) or a raw rate. During a Coast, `target` reads where it will stop: the Projection, clamped to the bounds.

- Events and the `{ finished }` promise work as for `setTarget`: `start` from Rest, `retarget` (to that same point) when it interrupts a moving Spring, `change` every frame, `rest` at the stop. A later `setTarget`, Coast or Jump interrupts it and resolves `{ finished: false }`; a `setTarget` keeps its velocity.
- `bounds: { min?, max? }`: at the exact moment the Coast crosses a bound (solved in closed form), it becomes a spring move toward that bound, with its velocity at that instant and the Spring's own setting. A Coast that starts beyond a bound springs back to it at once.
- `shift()` moves the glide, its Projection and its crossing point together; `setSetting()` applies only to the spring move at a bound.
- Reduced motion, per Spring: `snappy` (the default) glides on `sticky`, `instant` Jumps to where it would stop, `keep` glides as usual.
- `group.coast({ velocity: { x, y }, deceleration?, bounds?: { x, y } })`: per-key velocity and bounds, one deceleration, and one `rest` once every member stops.
- New types: `CoastOptions`, `GroupCoastOptions`.
