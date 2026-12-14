---
'@buttery-ui/motion': minor
---

Make Interruption observable and composable:

- `spring.on(event, listener)` subscribes to `change` (every frame the Spring moves, with `{ value, velocity }`), `start` (leaves Rest), `rest` (comes to Rest) and `retarget` (a moving Spring gets a new Target, with `{ previousTarget, target }`). It returns a function that unsubscribes.
- `setTarget` returns a promise that resolves `{ finished: true }` once the Spring comes to Rest at that Target, or `{ finished: false }` when a Retarget or a Jump interrupts it. It never rejects.
- `spring.shift(delta)` moves the position and the Target by the same amount and keeps velocity exactly (a Shift), for changes of reference frame such as layout changes.
- `spring.setSetting(setting)` changes the physics mid-flight, continuing from the current position and velocity with no jump.
- New types: `SpringEvents`, `SpringResult`, `RetargetEvent`, `Motion`.

The core size budget rises from 1 kB to 1.2 kB.
