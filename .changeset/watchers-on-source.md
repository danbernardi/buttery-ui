---
'@buttery-ui/motion': patch
---

Springs and Derived values keep their watchers themselves, so reporting a move each frame needs no WeakMap lookup, and costs nothing when nothing draws from them. No API change.
