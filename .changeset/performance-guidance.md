---
'@buttery-ui/motion': patch
---

The README has a Performance section: which output and how many `draw()` calls to use, and when to move to a canvas, with measured figures. The docs of `Samples`, `draw()`, `onFrame()` and `derive()` now say that the Samples passed to your function are only valid during that call.
