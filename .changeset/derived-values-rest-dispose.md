---
'@buttery-ui/motion': patch
---

Derived values are right in two more cases. After `dispose()`, a Derived value (Effects included) keeps its value and velocity when Reduced motion turns on or off. After a Rest, its velocity in the first frame of a new move is the average over that frame, however long the Rest was, instead of almost 0; a Jump just before the move is left out. For this, `derive()` now also runs `fn` when every source is at Rest (when made, and when they come to Rest or Jump), even if nothing reads the value. If `fn` throws, every read throws until it succeeds, and `dispose()` always stops the Derived value.
