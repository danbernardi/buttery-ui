# @buttery-ui/motion

## 0.3.1

### Patch Changes

- 27c5f8b: Invalid input now throws a `RangeError` or `TypeError` where it is given, in production too, with a message that names the option, the value received and what is valid. Calls such as `setTarget(NaN)`, `duration: 0`, `bounce: 1` and `restDistance: 0` used to run the frame loop forever with no error. Checked are initial values, Targets, Jumps, Shifts and velocities (finite numbers), `duration`, `stiffness`, `damping`, `mass`, `restDistance` and `restSpeed` (finite and above 0), `bounce` (between -1 and 1, both excluded) and Preset names. A call that throws changes nothing, and a Group checks every member before it moves any. For a change with no motion, call `jump()` instead of passing `duration: 0`. A `NaN` passed to `useSpring` or `useGroup` throws inside React.
- f081f27: Derived values are right in two more cases. After `dispose()`, a Derived value (Effects included) keeps its value and velocity when Reduced motion turns on or off. After a Rest, its velocity in the first frame of a new move is the average over that frame, however long the Rest was, instead of almost 0; a Jump just before the move is left out. For this, `derive()` now also runs `fn` when every source is at Rest (when made, and when they come to Rest or Jump), even if nothing reads the value. If `fn` throws, every read throws until it succeeds, and `dispose()` always stops the Derived value.
- 41ef506: The README and TSDoc now cover what the 0.3.0 review found wrong or missing; behavior doesn't change. `tilt()` and `stretch()` stay neutral while their Spring is dragged, so the docs show a second Spring that chases it and drives the Effect. The `autoSize()` examples never draw a size below 0, and make collapsed content `inert`. Also documented: `touch-action` for touch drags, a wrapper element for `useLayout` with `useDraw`, when `useDerive` recomputes, which sources trigger a redraw, drawing while time is paused, and starting styles for server-rendered HTML. README links work from npm.
- 0821b1e: `gesture()` and `draggable()` end cleanly when a release is lost or a drag is cancelled. A mouse or pen button lifted outside the element before the drag began no longer leaves the element following the pointer: the next move with no button held ends the gesture as a `cancel`. After a drag that ends in `cancel`, or a Release the browser sends no click for (as after most touch drags), the next click reaches the content, and a click from the keyboard or `click()` always does, even right after a Release. The pointer's own click that ends a real drag is still swallowed.
- c0fa9c5: `usePresence` keeps an exiting element mounted while it is caught or dragged. An exit now ends once every Spring, each member of a Group included, is at Rest at the last Target it was sent to, so a Catch no longer unmounts a closing sheet from under the pointer. `open` stays the source of truth: set it from `draggable()`'s `settle` event, so that a sheet released toward open stays. A Jump is never an arrival, even one to the Target: to cut an exit short, call `setTarget()` there after it. An element released mid-exit with nowhere to go stays mounted where it was left, until you move it or open it.
- 37490e0: In Reduced motion, a Spring never passes its Target, however fast it was thrown. Its velocity toward the Target is capped at the most that doesn't overshoot, at every start of a spring move: a Velocity handoff, a Retarget, a setting change, and a Coast that meets its bound (which now stops there) or starts beyond it. Position is still continuous, but velocity may drop at that moment. Velocity away from the Target, Springs with `reducedMotion: 'keep'`, and motion with Reduced motion off are unchanged.
- 8dc4b69: A callback that throws no longer stops other motion. In a frame, every Spring, listener and draw runs, then the first error is thrown from the frame, unchanged. Before, a `draw()` or `onFrame()` callback that kept throwing blocked every draw after it, and a `change` listener that threw could leave its Spring without a `rest` event and its promise unsettled. A draw that throws is no longer retried every frame: it runs again when one of its sources next moves. Outside a frame, such as in a listener called by `jump()`, every listener runs and the change completes before the caller gets the error. The same goes for Groups, `autoSize()` and `layout()`, which move every Spring first, and for `gesture()` and `draggable()`, which still emits `settle`. The test scheduler's `frame()` runs every callback of the frame, then throws the first error.
- 3a278b1: `useGroup` leaves a member that was moved directly (dragged, Jumped, Retargeted or Coasting) alone when a render changes only another member. It used to send that member back to its own unchanged target. The member still Retargets when its own target changes.

## 0.3.0

### Minor Changes

- 645a475: New entry point `@buttery-ui/motion/react`: `useSpring`, `useGroup`, `useDerive`, `useDraw` and `useReducedMotion`, and a `MotionProvider`, mounted once at the app root, that sets the engine-wide Reduced motion setting from React state (restoring `'system'` on unmount) and can pass in a scheduler for its subtree (such as a test scheduler for component tests). Hooks keep one instance for the component's life, Retarget when a render passes a new target, take a new setting mid-flight with no jump, and never re-render per frame. React is an optional peer dependency, used by this entry only.
- 5f3d9c6: `@buttery-ui/motion/react` gains `useLayout` and `usePresence`. `useLayout(ref, setting?, options?)` measures an element after every commit and plays a Layout animation for any change in its Layout box, with no manual snapshot: a change mid-animation is a Shift, and scrolling plays nothing. `usePresence(open, springs)` keeps a subtree mounted after `open` turns `false` until the given Springs and Groups reach Rest, then unmounts it with one re-render; opening again mid-exit keeps it mounted. Neither re-renders per frame.
- 3177a9a: Springs and Groups gain `atRest`, which reads whether they are at Rest now (for a Group, every member). `usePresence` waits on it, and its parameter type is named `ExitMotion`. `useDerive` no longer leaves a Derived value subscribed when React throws a render away (Strict Mode's second call, a render that never commits).

### Patch Changes

- 57b0946: `draw()` compares each returned value with the one it last wrote before converting it to a string, and keeps what it wrote across frames instead of building a new object of strings every frame. What reaches the element is unchanged.
- a0090d9: `draw()` converts each property name to its CSS name once and reuses it, instead of on every write.
- c43f6a8: The frame loop no longer removes and re-adds every `draw()` and `onFrame()` job from the set that holds the Springs on every frame: draws are queued in a per-frame list and run once, after the Springs that moved them.
- c7c12e7: The README has a Performance section: which output and how many `draw()` calls to use, and when to move to a canvas, with measured figures. The docs of `Samples`, `draw()`, `onFrame()` and `derive()` now say that the Samples passed to your function are only valid during that call.
- 273555d: Read the OS Reduced motion preference once, on first use, and keep it current from the media query's `change` event, instead of asking the browser on every Derived read and every `setTarget()`. Importing the core still has no side effects.
- f71cc48: Springs compute their curve's natural frequency and damping ratio once when a curve starts (a Retarget, a settings change, or crossing a bound), not on every solve. Motion is unchanged.
- f793edb: A Spring is one object with shared methods instead of about 20 closures, so it takes much less memory and a frame costs less, most of all with thousands of Springs. Methods still work when taken off the Spring (`const { setTarget } = x`). The Spring object itself looks different at runtime: its methods and readings are getters on its prototype, so `{ ...x }`, `Object.keys(x)` and `JSON.stringify(x)` no longer give them, and a method can't be replaced by assignment (`x.setTarget = fn` throws). The measured gain of this and the other speed changes in this release is in the [performance ledger](https://github.com/danbernardi/buttery-ui/blob/main/packages/motion/bench/LEDGER.md).
- 658c988: A Spring converts its setting to physics once per setting, not on every `setTarget()`, `coast()` or settings change, which makes interrupt storms cheaper. A setting is now read once, when given: to change it, call `setSetting()` rather than changing the object passed.
- cc62180: A Spring now solves its Sample at most once per frame, however many readers (`draw()`, Derived values, Effects) read its `value` and `velocity`. Any Interruption or settings change still takes effect at once, in the same frame.
- f69e769: Springs and Derived values keep their watchers themselves, so reporting a move each frame needs no WeakMap lookup, and costs nothing when nothing draws from them. No API change.

## 0.2.0

### Minor Changes

- 167d453: `draggable()` gains `setBounds()` and `setSnapPoints()`, to change its bounds and Snap points without recreating it, such as from a `ResizeObserver`. They take the same shapes as the options and apply from the next press; a Coast in flight keeps its bounds, and an element at Rest is never moved by them.

### Patch Changes

- c528923: `layout()` draws its Layout delta from creation: writing to `delta` (for example `delta.springs.x.jump()` to hold a dragged element under the pointer) draws the element before any `play()`. Creating it still changes nothing visible, and the element's own inline `transform` is read again each time the delta leaves zero, so a change made to it after creation is kept.
- fd52798: `layout()` ignores scrolling: scrolling the page, or a container the element sits in, between `snapshot()` and `play()` no longer plays as a layout change. It animates a change in Layout box only, and with a real layout change only that change. `box` still reports the viewport box measured last. `position: sticky` is a documented limitation.

## 0.1.0

### Minor Changes

- 9f3498c: Add `autoSize(element, setting?, options?)`, from the new `@buttery-ui/motion/layout` entry: Springs whose Target is an element's measured size, so a container can animate to the size of its content (an accordion panel, a dropzone). Measure an inner element that keeps its natural size, and draw the Springs onto the outer one.
  
  - It returns a `height` Spring, or `width`, or both, as `axis` (`'height'` by default, `'width'` or `'both'`) says, starting at Rest at the element's layout size (`offsetHeight` / `offsetWidth`).
  - Whenever the element resizes, at Rest or mid-flight, the Springs Retarget to its new size and continue from where they are, with no jump.
  - `collapse()` springs to zero and stays there however the element resizes, and `expand()` springs back to its current size and follows it again. Both are Retargets, so either one reverses the other mid-flight with no jump. They return a promise resolving `{ finished: true }` once every Spring comes to Rest, or `{ finished: false }` if one is interrupted first (including by the element resizing on the way). `expanded` reads which one it is; start collapsed with `expanded: false`.
  - `setting` (as for `spring()` and `layout()`) and the Springs' own options (`scheduler`, rest thresholds, `reducedMotion`) are passed to each Spring. `dispose()` stops observing the element and leaves the Springs usable.
  
  New types: `AutoSize`, `AutoSizeAxis`, `AutoSizeElement` (the part of an element it measures), `AutoSizeOptions` and `AutoSizeSprings`.
- 358aad3: Add Coasts: `spring.coast({ velocity?, deceleration?, bounds? })` glides on the Spring's velocity (its current one by default) and slows at a steady rate, with no spring force, to Rest exactly at its Projection: the same point `projection()` gives, with the same deceleration Presets (`slippery` by default, `firm`, `sticky`) or a raw rate. During a Coast, `target` reads where it will stop: the Projection, clamped to the bounds.
  
  - Events and the `{ finished }` promise work as for `setTarget`: `start` from Rest, `retarget` (to that same point) when it interrupts a moving Spring, `change` every frame, `rest` at the stop. A later `setTarget`, Coast or Jump interrupts it and resolves `{ finished: false }`; a `setTarget` keeps its velocity.
  - `bounds: { min?, max? }`: at the exact moment the Coast crosses a bound (solved in closed form), it becomes a spring move toward that bound, with its velocity at that instant and the Spring's own setting. A Coast that starts beyond a bound springs back to it at once.
  - `shift()` moves the glide, its Projection and its crossing point together; `setSetting()` applies only to the spring move at a bound.
  - Reduced motion, per Spring: `snappy` (the default) glides on `sticky`, `instant` Jumps to where it would stop, `keep` glides as usual.
  - `group.coast({ velocity: { x, y }, deceleration?, bounds?: { x, y } })`: per-key velocity and bounds, one deceleration, and one `rest` once every member stops.
  - New types: `CoastOptions`, `GroupCoastOptions`.
- b745082: Add `derive(sources, fn)`: a Derived value computed from the `value` and `velocity` of named sources (Springs, other Derived values, any `Source`). It is recomputed lazily, at most once per frame in which a source moved, and never while they are still. Its `velocity` is the rate its value changed over the last frame, 0 while every source is still. Pass it to `draw`, `onFrame` or another `derive` like a Spring; `dispose()` releases it when its sources outlive it.
  
  Add two Effects built on it, each a few lines long so they read as examples:
  
  - `stretch(source, { max, speed })`: two scales, `along` and `across` the motion, whose product is always 1, so a moving element stretches without changing volume.
  - `tilt(source, { max, speed })`: an angle in degrees that leans with the source's velocity.
  
  Both are neutral at Rest (`1`/`1` and `0`).
- 021838c: Add `draggable(element, options)`, from `@buttery-ui/motion/gestures`: catch → follow → coast → snap in one call. It drives the Springs given for `x`, `y` or both; draw the element from them as usual.
  
  - Catch: pressing while a Spring moves stops it under the pointer (a Jump to where it is), so its pending promise resolves `{ finished: false }`.
  - Follow: dragging moves the Springs with the pointer on their axes, with Rubber band past `bounds` (`rubberBand`: how far past a bound a drag can ever go, 200 px by default, or `false` to hold at the bounds). A drag that picks up an element past a bound continues from where it is, with no jump.
  - Release with `snapPoints`: each axis springs to the Snap point `selectSnapPoint()` picks from its Projection, a flick faster than `flickVelocity` advancing at least one step, with the pointer's velocity handed to the Spring. An axis with Snap points and no bounds is bounded by its outermost Snap points.
  - Release with none: each axis Coasts on the pointer's velocity within its bounds, and springs back to a bound it crosses.
  - A tap that caught a moving element settles it as a still Release would; a tap on a resting element leaves it be. A cancelled gesture settles as a still Release.
  - `deceleration` sets both how far a Coast glides and the Projection Snap points are picked from; Reduced motion shortens both, and leaves the drag itself unchanged. `threshold` and `scheduler` are passed to `gesture()`.
  - It returns a `Draggable` (`on`, `dispose`) that emits the gesture's events, and `settle` right after the Release, tap or cancel that settles the Springs, carrying `result`: the promise of that move, `{ finished: true }` once every Spring comes to Rest, `{ finished: false }` as soon as one is interrupted (such as by a Catch, or a `setTarget` that captures a Coasting element). Its listeners run after the Springs have moved. New types: `Draggable`, `DraggableEvents`, `DraggableSettle`, `DraggableOptions`.
  
  The `Bounds` type is now exported from the core entry too, where `spring.coast()` uses it; the gestures entry still re-exports it.
- 78bea47: Add `draw(element, sources, fn)`: connects an element to named Springs. `fn` receives each source's `value` and `velocity` and returns a style object, which is written to the element's inline style at once, then at most once per frame however many of its Springs moved, outside any framework's render cycle. Only properties that changed since the last write are written; CSS custom properties (`'--progress'`) keep their names, camelCase names are written as CSS names, and a property no longer returned (or returned as `undefined`) is removed. A Jump is drawn on the next frame.
  
  Add `onFrame(sources, fn)`: the raw escape hatch `draw` is built on, for canvas, SVG attributes or anything else. `fn` runs at once, then once per frame while any source moves.
  
  Both return one function that stops drawing and releases every subscription. Nothing runs while every source is at Rest.
- 758d182: First public release, with the core, `@buttery-ui/motion/gestures` and `@buttery-ui/motion/layout`. The package now ships a README (install, the core concepts, an example per entry point and each entry point's size against its budget) and a LICENSE. Every public export and every member of its interfaces has TSDoc, so editors and coding agents can explain the API inline. Go-to-definition opens the TypeScript source.
- e2915ad: Add the math behind gestures, as pure functions with one signature each.
  
  - `projection(position, velocity, deceleration?)`: the Projection, where a Coast from `position` with `velocity` (units per second) comes to Rest. Velocity slows at a steady rate, as in native scroll views. `deceleration` is a Preset name or the fraction of velocity kept every millisecond; `decelerations` lists the Presets: `slippery` (0.998, the default), `firm` (0.99) and `sticky` (0.98). In Reduced motion it uses `sticky` (or the given rate, if stickier), so a flick travels a shorter distance. Both `projection` and `decelerations` are exported from the core entry, and again from `@buttery-ui/motion/gestures`. New types: `Deceleration`, `DecelerationName`.
  
  A new entry point, `@buttery-ui/motion/gestures`, within a size budget of 1.9 kB, minified and brotlied, checked in CI:
  
  - `selectSnapPoint(points, position, velocity, options?)`: the index of the Snap point nearest to the Projection. A flick faster than `flickVelocity` (500 units/s by default) that would land back on the Snap point it started nearest to advances one step in its direction instead, staying put at the ends. Snap points may be in any order. New type: `SnapOptions`.
  - `rubberBand(value, bounds, range)`: a dragged value with resistance past `bounds`, as native scroll views do. It is unchanged within bounds, continuous at them, always moves the same way as the drag, and never goes `range` past a bound. A side left out of `bounds` is free. New type: `Bounds`.
- 48631a9: Add `gesture(element, options)`, from `@buttery-ui/motion/gestures`: a pointer gesture on an element along `x`, `y` or `both` (the default), with a movement `threshold` (5 px by default) that tells taps from drags. Subscribe with `on(event, listener)`; `dispose()` stops listening.
  
  - `press` when the pointer goes down, then `catch` if the press lands while one of the `springs` given in the options is moving (a Catch).
  - `dragStart` once the pointer moves past the threshold, and `drag` on every move of a drag, with the offset since the press.
  - `release` when the pointer lets go at the end of a drag (a Release), with the pointer's `velocity` (px/s, from the last 80 ms only, so a pointer held still before letting go reads zero) and the `projection` of the offset: where a Coast with that velocity would come to Rest, computed with `projection()` and the `deceleration` option (`slippery` by default).
  - `tap` instead of `release` when the pointer lets go without having moved past the threshold, with where it let go and its offset.
  - `cancel` when the browser takes the pointer over (for example to scroll), or when a single-axis gesture moves mostly along the other axis before a drag begins and is given up.
  
  Taps reach links and buttons inside the element; the element captures the pointer only once a drag begins, the click that ends a drag is swallowed, and native dragging of images and links inside is prevented.
  
  New types: `Gesture`, `GestureAxis`, `GestureElement` (the part of an element it listens on), `GestureEvents`, `GestureMove`, `GestureOptions`, `GesturePress`, `GestureRelease` and `Vector` (an amount along x and y: an offset or a velocity).
- ca93e3f: Add `group(initial, setting?, options?)`: several named Springs (such as x, y, scale) that share one setting, are set together, and rest together.
  
  - `group.setTarget({ x, y })` moves only the keys given, with an optional per-key Velocity handoff (`{ velocity: { x } }`). It returns a promise that resolves `{ finished: true }` once the whole Group is at Rest, or `{ finished: false }` as soon as a member it set is interrupted. It never rejects.
  - `group.on('start' | 'rest', listener)`: `rest` fires once per motion, when the last moving member comes to Rest.
  - `group.setSetting(setting)` changes every member's setting mid-flight.
  - `group.springs.x` is a full Spring: it can be read, set or given its own physics, and the Group still tracks it.
  - `group.value`, `group.velocity` and `group.target` read every member by key.
  - New types: `Group`, `GroupEvents`, `GroupOptions`, `GroupSetTargetOptions`.
- 99369b6: Initial package: an ES module with type declarations, zero runtime dependencies and no import side effects, so it is safe to import in server rendering. The whole core entry fits a size budget of 2.9 kB, minified and brotlied, checked in CI.
- 4516bfb: Add Layout animation in a new entry, `@buttery-ui/motion/layout`: `layout(element, setting?, options?)` snapshots an element's layout box, and after a DOM change `play()` draws it where it was and springs it to its new position and size. It is drawn through `draw()` with a `transform` (`translate` and `scale`) only while it is away from its box; the element's own inline `transform` is kept, composed while it moves and written back as it was at Rest.
  
  - A layout change while it is still moving is a Shift: its Layout delta moves by the change, keeping its velocity, so rapid reorders never jump.
  - A size growing from zero springs from a scale of 0; a size shrinking to zero, which no scale can draw, is drawn at once (its position still springs). The scale never goes below 0, so a bouncy shrink never mirrors the element.
  - An edge that didn't move is not animated, and one mid-flight keeps its course.
  - `play()` resolves `{ finished: true }` at Rest in the new box, or `{ finished: false }` when a later change interrupts it. It never rejects.
  - `delta` (its Layout delta) is the Group of `x`, `y`, `width` and `height` Springs behind it, for Effects or `setSetting` mid-flight; `box` is the last measured layout box; `dispose()` draws the element in its box and releases everything.
  - New types: `Layout`, `LayoutElement`, `LayoutOptions`, `LayoutKey`, `Box`.
- 063dd84: Add Reduced motion at the engine level.
  
  - `isReducedMotion()` reports whether it is in effect. By default it follows the OS `prefers-reduced-motion` preference, read live, so it reacts when the preference changes. The preference is read only when first needed, never at import, and is `false` where there is no browser.
  - `setReducedMotion(setting)` sets it for the whole engine: `true` or `false` forces it on or off, `'system'` follows the OS again, and any `{ matches }` object (such as a `MediaQueryList`, or a fake in tests) can be followed instead.
  - A new `reducedMotion` option on `spring()` and `group()` picks what each Spring does in Reduced motion: `'snappy'` (the default) moves with the `snappy` Preset, with no overshoot; `'instant'` Jumps straight to each Target, resolving `{ finished: true }` at once; `'keep'` moves as usual, for motion that is itself the content. It applies from each new Target, so a move already under way finishes as it started.
  - `stretch` and `tilt` stay neutral (`1`/`1` and `0`) in Reduced motion, and turn neutral the moment it turns on, even mid-flight or while time is paused: a Derived value now also recomputes once when Reduced motion turns on or off.
- 87c15d4: Springs are configurable by feel. `spring(initial, setting?, options?)` now takes any `SpringSetting`: a Preset name (`'snappy'`, `'smooth'`, `'bouncy'`, `'gentle'`), `{ duration, bounce }` (duration in seconds, bounce between -1 and 1), or `{ stiffness, damping, mass }`. The setting is optional and defaults to `'smooth'`, and `setSetting()` accepts the same three forms. `presets` lists the Presets in duration/bounce terms, `toPhysics()` converts any setting to raw physics, and `describeSetting()` converts any setting to its equivalent duration and bounce; the two round-trip exactly.
  
  Rest is now relative to each move by default: a Spring may come to Rest within 1/1000 of the distance it travels (counting the momentum it starts with), with a tiny absolute minimum, so pixel and 0→1 Springs both stop when they visibly stop. The new `restDistance` and `restSpeed` options override the thresholds.
- 7580e89: Add `spring(initial, setting, options?)`: a number that moves toward its Target with closed-form damped spring physics (`PhysicsSetting`: `stiffness`, `damping`, optional `mass`). Springs support setting a Target (a moving Spring Retargets from its current position and velocity, optionally with a handed-off velocity), Jump, and reading `value`, `velocity` and `target`. All Springs of a scheduler share one frame loop, and Springs at Rest leave it. The scheduler is injectable: `animationFrameScheduler` by default, `createTestScheduler()` for virtual time in tests.
- d024110: Make Interruption observable and composable:
  
  - `spring.on(event, listener)` subscribes to `change` (every frame the Spring moves, with `{ value, velocity }`), `start` (leaves Rest), `rest` (comes to Rest) and `retarget` (a moving Spring gets a new Target, with `{ previousTarget, target }`). It returns a function that unsubscribes.
  - `setTarget` returns a promise that resolves `{ finished: true }` once the Spring comes to Rest at that Target, or `{ finished: false }` when a Retarget or a Jump interrupts it. It never rejects.
  - `spring.shift(delta)` moves the position and the Target by the same amount and keeps velocity exactly (a Shift), for changes of reference frame such as layout changes.
  - `spring.setSetting(setting)` changes the physics mid-flight, continuing from the current position and velocity with no jump.
  - New types: `SpringEvents`, `SpringResult`, `RetargetEvent`, `Motion`.
- 36316c5: Add `timeControl(scheduler?)`, which controls engine time for every Spring on a scheduler (the default one when none is given). Set `timeScale` to slow motion down (`0.25`) or speed it up (`2`); changing it mid-flight keeps every Spring's position and velocity continuous. `pause()` freezes all motion and stops requesting frames, `resume()` continues from where it was, and `step(ms?)` pauses if needed and advances exactly one frame (1000 / 60 ms at the current Time scale by default).

### Patch Changes

- ecf8422: Fix a leap on the first frame of a move that starts right after a Shift or Jump at Rest of a drawn Spring: the draw's frame job held the loop at the time of its last frame, however long ago, so the new move started from that stale time. A Jump or Shift at Rest now reads the time first, as any reading does.
