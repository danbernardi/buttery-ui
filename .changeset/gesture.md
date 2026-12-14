---
'@buttery-ui/motion': minor
---

Add `gesture(element, options)`, from `@buttery-ui/motion/gestures`: a pointer gesture on an element along `x`, `y` or `both` (the default), with a movement `threshold` (5 px by default) that tells taps from drags. Subscribe with `on(event, listener)`; `dispose()` stops listening.

- `press` when the pointer goes down, then `catch` if the press lands while one of the `springs` given in the options is moving (a Catch).
- `dragStart` once the pointer moves past the threshold, and `drag` on every move of a drag, with the offset since the press.
- `release` when the pointer lets go at the end of a drag (a Release), with the pointer's `velocity` (px/s, from the last 80 ms only, so a pointer held still before letting go reads zero) and the `projection` of the offset: where a Coast with that velocity would come to Rest, computed with `projection()` and the `deceleration` option (`slippery` by default).
- `tap` instead of `release` when the pointer lets go without having moved past the threshold, with where it let go and its offset.
- `cancel` when the browser takes the pointer over (for example to scroll), or when a single-axis gesture moves mostly along the other axis before a drag begins and is given up.

Taps reach links and buttons inside the element; the element captures the pointer only once a drag begins, the click that ends a drag is swallowed, and native dragging of images and links inside is prevented.

New types: `Gesture`, `GestureAxis`, `GestureElement` (the part of an element it listens on), `GestureEvents`, `GestureMove`, `GestureOptions`, `GesturePress`, `GestureRelease` and `Vector` (an amount along x and y: an offset or a velocity).
