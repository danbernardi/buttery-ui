---
'@buttery-ui/motion': minor
---

Add `autoSize(element, setting?, options?)`, from the new `@buttery-ui/motion/layout` entry: Springs whose Target is an element's measured size, so a container can animate to the size of its content (an accordion panel, a dropzone). Measure an inner element that keeps its natural size, and draw the Springs onto the outer one.

- It returns a `height` Spring, or `width`, or both, as `axis` (`'height'` by default, `'width'` or `'both'`) says, starting at Rest at the element's layout size (`offsetHeight` / `offsetWidth`).
- Whenever the element resizes, at Rest or mid-flight, the Springs Retarget to its new size and continue from where they are, with no jump.
- `collapse()` springs to zero and stays there however the element resizes, and `expand()` springs back to its current size and follows it again. Both are Retargets, so either one reverses the other mid-flight with no jump. They return a promise resolving `{ finished: true }` once every Spring comes to Rest, or `{ finished: false }` if one is interrupted first (including by the element resizing on the way). `expanded` reads which one it is; start collapsed with `expanded: false`.
- `setting` (as for `spring()` and `layout()`) and the Springs' own options (`scheduler`, rest thresholds, `reducedMotion`) are passed to each Spring. `dispose()` stops observing the element and leaves the Springs usable.

New types: `AutoSize`, `AutoSizeAxis`, `AutoSizeElement` (the part of an element it measures), `AutoSizeOptions` and `AutoSizeSprings`.
