---
'@buttery-ui/motion': patch
---

`usePresence` keeps an exiting element mounted while it is caught or dragged. An exit now ends once every Spring, each member of a Group included, is at Rest at the last Target it was sent to, so a Catch no longer unmounts a closing sheet from under the pointer. `open` stays the source of truth: set it from `draggable()`'s `settle` event, so that a sheet let go toward open stays. An element let go mid-exit with nowhere to go stays mounted where it was left, until you move it or open it.
