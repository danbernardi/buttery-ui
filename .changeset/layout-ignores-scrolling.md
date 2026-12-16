---
'@buttery-ui/motion': patch
---

`layout()` ignores scrolling: scrolling the page, or a container the element sits in, between `snapshot()` and `play()` no longer plays as a layout change. It animates a change in Layout box only, and with a real layout change only that change. `box` still reports the viewport box measured last. `position: sticky` is a documented limitation.
