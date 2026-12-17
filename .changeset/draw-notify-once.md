---
'@buttery-ui/motion': patch
---

A `draw()` or `onFrame()` with several sources moving in the same frame is queued by the first one; the others find it queued and do nothing more, instead of each asking the frame loop to run it.
