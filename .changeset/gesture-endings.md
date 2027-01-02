---
'@buttery-ui/motion': patch
---

`gesture()` and `draggable()` end cleanly when a release is lost or a drag is cancelled. A mouse or pen button lifted outside the element before the drag began no longer leaves the element following the pointer: the next move with no button held ends the gesture as a `cancel`. After a drag that ends in `cancel`, or a Release the browser sends no click for (as after most touch drags), the next click reaches the content, and a click from the keyboard or `click()` always does, even right after a Release. The pointer's own click that ends a real drag is still swallowed.
