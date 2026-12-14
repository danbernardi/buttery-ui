---
'@buttery-ui/motion': minor
---

Add Layout animation in a new entry, `@buttery-ui/motion/layout`: `layout(element, setting?, options?)` snapshots an element's layout box, and after a DOM change `play()` draws it where it was and springs it to its new position and size (a `transform` with `translate` and `scale`, written only while it is away from its box).

- A layout change while it is still moving is a Shift: its offset moves by the change, keeping its velocity, so rapid reorders never jump.
- An edge that didn't move is not animated, and one mid-flight keeps its course.
- `play()` resolves `{ finished: true }` at Rest in the new box, or `{ finished: false }` when a later change interrupts it. It never rejects.
- `offset` is the Group of `x`, `y`, `width` and `height` Springs behind it, for Effects; `box` is the last measured layout box; `dispose()` draws the element in its box and releases everything.
- New types: `Layout`, `LayoutElement`, `LayoutOptions`, `LayoutKey`, `Box`.
