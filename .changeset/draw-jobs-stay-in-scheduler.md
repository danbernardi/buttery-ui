---
'@buttery-ui/motion': patch
---

The frame loop no longer removes and re-adds every `draw()` and `onFrame()` job from the set that holds the Springs on every frame: draws are queued in a per-frame list and run once, after the Springs that moved them.
