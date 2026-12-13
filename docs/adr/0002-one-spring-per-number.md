# One spring per number; groups are sugar

A **Spring** animates exactly one number. Multi-axis motion uses a **Group** (single-number springs that share a setting and a single **Rest** event), and colors and strings are produced in `draw` by mapping numbers, often a 0→1 progress value. The spring equation is linear, so one 2D spring behaves exactly like two separate springs with the same setting: nothing is lost in motion. Separate springs also allow different physics per axis and let an axis at rest drop out of the frame loop. The per-spring cost (one exact-formula evaluation per frame) is negligible next to DOM writes, which `draw` batches anyway.

## Considered options

- **Vector/object springs** (`spring({ x, y })`): one call is convenient, but it forces shared physics and makes interruption harder to reason about. The convenience comes back through Groups.
- **Built-in color interpolation**: rejected for v1; mapping a progress value lets the consumer choose the color space (e.g. OKLCH).
