---
'@buttery-ui/motion': patch
---

A callback that throws no longer stops other motion. In a frame, every Spring, listener and draw runs, then the first error is thrown from the frame, unchanged. Before, a `draw()` or `onFrame()` callback that kept throwing blocked every draw after it, and a `change` listener that threw could leave its Spring without a `rest` event and its promise unsettled. A draw that throws is no longer retried every frame: it runs again when one of its sources next moves. Outside a frame, such as in a listener called by `jump()`, every listener runs and the change completes before the caller gets the error. The same goes for Groups, `autoSize()` and `layout()`, which move every Spring first, and for `gesture()` and `draggable()`, which still emits `settle`. The test scheduler's `frame()` runs every callback of the frame, then throws the first error.
