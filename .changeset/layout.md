---
'@buttery-ui/motion': minor
---

Add Layout animation in a new entry, `@buttery-ui/motion/layout`: `layout(element, setting?, options?)` snapshots an element's layout box, and after a DOM change `play()` draws it where it was and springs it to its new position and size. It is drawn through `draw()` with a `transform` (`translate` and `scale`) only while it is away from its box; the element's own inline `transform` is kept, composed while it moves and written back as it was at Rest.

- A layout change while it is still moving is a Shift: its Layout delta moves by the change, keeping its velocity, so rapid reorders never jump.
- A size growing from zero springs from a scale of 0; a size shrinking to zero, which no scale can draw, is drawn at once (its position still springs). The scale never goes below 0, so a bouncy shrink never mirrors the element.
- An edge that didn't move is not animated, and one mid-flight keeps its course.
- `play()` resolves `{ finished: true }` at Rest in the new box, or `{ finished: false }` when a later change interrupts it. It never rejects.
- `delta` (its Layout delta) is the Group of `x`, `y`, `width` and `height` Springs behind it, for Effects or `setSetting` mid-flight; `box` is the last measured layout box; `dispose()` draws the element in its box and releases everything.
- New types: `Layout`, `LayoutElement`, `LayoutOptions`, `LayoutKey`, `Box`.
