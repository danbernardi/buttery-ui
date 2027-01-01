# A Coast is a move a Spring makes

A thrown element should glide and slow to a stop, not be pulled toward a point by a spring. We made that glide a **Coast**: a second kind of move on the existing **Spring** (`spring.coast({ velocity, deceleration, bounds })`), not a separate value type. `draw`, **Effects**, **Catch** and `draggable` all hold the same Spring for the whole gesture: follow, Coast, hit a bound, spring back. A separate value would force every one of them to swap which value an element follows partway through a motion. During a Coast the Spring's `target` reads the exact point it will stop at: its **Projection**, clamped to the bounds (the bound, if it will cross one). So `target`, **Shift**, the `retarget` event, `{ finished }` promises and **Rest** keep their meaning with no special cases. Projection and Coast share one deceleration model and its Presets (`slippery`, `firm`, `sticky`), so a Coast that crosses no bound always comes to Rest exactly at its Projection.

## Considered options

- **A separate `decay()` value**: cleaner in name, but every consumer of a moving element would need to switch sources mid-motion.
- **Decay hidden inside `draggable`**: no new public API, but Recipes (fling-to-dock, free canvases) could not coast on their own.
- **Keep the spring coast** (spring toward the Projection with a Velocity handoff): simplest, but a free throw feels springy rather than gliding.

## Consequences

- "Spring" now names the engine's moving value, not only spring physics: a Spring moves toward its **Target** or Coasts. The glossary says so.
- A Coast that crosses its bounds becomes a spring move toward the bound at the exact crossing time, using the Spring's own setting, as native scroll views do. This stays closed-form and deterministic under the test scheduler.
- Reduced motion applies to Coasts through each Spring's existing choice: `snappy` switches to the `sticky` deceleration and stops the Coast at a bound it reaches (velocity that would carry it past is dropped), `instant` Jumps to the Projection, clamped to the bounds, `keep` is unchanged.
- Constant acceleration (gravity, bouncing) and a public protocol for custom value types are left to a later milestone.
