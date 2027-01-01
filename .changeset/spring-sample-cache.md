---
"@buttery-ui/motion": patch
---

A Spring now solves its Sample at most once per frame, however many readers (`draw()`, Derived values, Effects) read its `value` and `velocity`. Any Interruption or settings change still takes effect at once, in the same frame.
