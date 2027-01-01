---
'@buttery-ui/motion': patch
---

`draw()` converts each property name to its CSS name once and reuses it, instead of on every write.
