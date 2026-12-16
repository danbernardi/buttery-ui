---
'@buttery-ui/motion': minor
---

`draggable()` gains `setBounds()` and `setSnapPoints()`, to change its bounds and Snap points without recreating it, such as from a `ResizeObserver`. They take the same shapes as the options and apply from the next press; a Coast in flight keeps its bounds, and an element at Rest is never moved by them.
