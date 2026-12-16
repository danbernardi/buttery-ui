---
'@buttery-ui/motion': patch
---

`layout()` draws its Layout delta from creation: writing to `delta` (for example `delta.springs.x.jump()` to hold a dragged element under the pointer) draws the element before any `play()`. Creating it still changes nothing visible, and the element's own inline `transform` is read again each time the delta leaves zero, so a change made to it after creation is kept.
