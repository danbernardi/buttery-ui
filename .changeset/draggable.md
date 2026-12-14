---
'@buttery-ui/motion': minor
---

Add `draggable(element, options)`, from `@buttery-ui/motion/gestures`: catch → follow → coast → snap in one call. It drives the Springs given for `x`, `y` or both; draw the element from them as usual.

- Catch: pressing while a Spring moves stops it under the pointer (a Jump to where it is), so its pending promise resolves `{ finished: false }`.
- Follow: dragging moves the Springs with the pointer on their axes, with Rubber band past `bounds` (`rubberBand`: how far past a bound a drag can ever go, 200 px by default, or `false` to hold at the bounds). A drag that picks up an element past a bound continues from where it is, with no jump.
- Release with `snapPoints`: each axis springs to the Snap point `selectSnapPoint()` picks from its Projection, a flick faster than `flickVelocity` advancing at least one step, with the pointer's velocity handed to the Spring. An axis with Snap points and no bounds is bounded by its outermost Snap points.
- Release with none: each axis Coasts on the pointer's velocity within its bounds, and springs back to a bound it crosses.
- A tap that caught a moving element settles it as a still Release would; a tap on a resting element leaves it be. A cancelled gesture settles as a still Release.
- `deceleration` sets both how far a Coast glides and the Projection Snap points are picked from; Reduced motion shortens both, and leaves the drag itself unchanged. `threshold` and `scheduler` are passed to `gesture()`.
- It returns a `Draggable` (`on`, `dispose`) that emits the gesture's events, and `settle` right after the Release, tap or cancel that settles the Springs, carrying `result`: the promise of that move, `{ finished: true }` once every Spring comes to Rest, `{ finished: false }` as soon as one is interrupted (such as by a Catch, or a `setTarget` that captures a Coasting element). Its listeners run after the Springs have moved. New types: `Draggable`, `DraggableEvents`, `DraggableSettle`, `DraggableOptions`.

The `Bounds` type is now exported from the core entry too, where `spring.coast()` uses it; the gestures entry still re-exports it.
