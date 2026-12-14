---
'@buttery-ui/motion': minor
---

Add `draw(element, sources, fn)`: connects an element to named Springs. `fn` receives each source's `value` and `velocity` and returns a style object, which is written to the element's inline style at once, then at most once per frame however many of its Springs moved, outside any framework's render cycle. Only properties that changed since the last write are written; CSS custom properties (`'--progress'`) keep their names, camelCase names are written as CSS names, and a property no longer returned (or returned as `undefined`) is removed. A Jump is drawn on the next frame.

Add `onFrame(sources, fn)`: the raw escape hatch `draw` is built on, for canvas, SVG attributes or anything else. `fn` runs at once, then once per frame while any source moves.

Both return one function that stops drawing and releases every subscription. Nothing runs while every source is at Rest.
