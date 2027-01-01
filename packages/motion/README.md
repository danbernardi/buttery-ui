# @buttery-ui/motion

An interruptible spring engine: springs you can Catch, and whose velocity you design with.

Every motion is a **Spring**, a number whose position and velocity are known at every instant. So any motion can be interrupted mid-flight (retargeted, caught, thrown, shifted) without a jump. It is framework-agnostic: you connect Springs to elements with `draw()`, outside any framework's render cycle.

- Zero runtime dependencies, ES modules with type declarations
- No import side effects, and no browser globals touched at import: safe in server rendering
- Four entry points, each within a size budget checked in CI. React is an optional peer dependency, used only by `@buttery-ui/motion/react`

> **0.x:** the API may still change between minor versions. Each change is listed in the [changelog](https://github.com/danbernardi/buttery-ui/blob/main/packages/motion/CHANGELOG.md).

## Install

```sh
npm install @buttery-ui/motion
# or: pnpm add @buttery-ui/motion / yarn add @buttery-ui/motion
```

| Entry point                   | What it holds                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `@buttery-ui/motion`          | Springs, Groups, `draw()`, Derived values, Effects, Presets, Reduced motion, Time scale |
| `@buttery-ui/motion/gestures` | `gesture()`, `draggable()`, Snap points, Rubber band, Projection                       |
| `@buttery-ui/motion/layout`   | `autoSize()` and `layout()`: Springs that follow an element's measured layout          |
| `@buttery-ui/motion/react`    | Hooks (`useSpring`, `useGroup`, `useDerive`, `useDraw`, `useLayout`, `usePresence`, `useReducedMotion`) and `MotionProvider` |

## Concepts

- **Spring**: a value that moves toward its **Target** with damped spring physics, or **Coasts** on its velocity until it stops. It comes to **Rest** when it is close enough to stopped, in both position and speed.
- **Retarget**: giving a moving Spring a new Target. It carries on from its current position and velocity, with no jump and no restart. In Reduced motion, velocity toward the new Target may drop, so that it never overshoots. Every **Interruption** works this way: a Retarget, a Coast, a **Jump** (straight to a value with zero velocity) or a **Catch** (a press that stops it under the pointer).
- **Shift**: moving a Spring's position and Target by the same amount while keeping its velocity, so a change of reference frame, such as a layout change, causes no visible jump.
- **Velocity handoff**: starting a Spring with velocity measured elsewhere, usually from a pointer **Release**, so motion continues instead of starting from a standstill.
- **Preset**: a named setting described by how it feels: `'snappy'`, `'smooth'` (the default), `'bouncy'` and `'gentle'`. A setting can also be `{ duration, bounce }` or raw `{ stiffness, damping, mass }`.
- **Group**: several Springs that share one setting, are set together, and are at Rest only once all of them are.
- **Derived value**: a value computed from the position and velocity of Springs or other Derived values. An **Effect**, such as `stretch()` or `tilt()`, is a ready-made Derived value driven by velocity. It is neutral while its Spring is dragged: see [Effects during a drag](#effects-during-a-drag).
- **Projection**: where a Coast with a given velocity comes to Rest. A Release uses it to choose a **Snap point**. A **Flick**, a Release faster than the flick velocity, always advances at least one Snap point.
- **Layout animation**: turning a change in an element's **Layout box** (its position and size within its scroll containers) into spring motion. Its **Layout delta** is how far the element is drawn from its Layout box, which springs to zero. Scrolling is not a layout change, so it plays no motion.
- **Reduced motion**: following the OS setting by default (a change in the OS is followed at once, mid-animation too), Springs settle with no overshoot, however fast they are thrown, and velocity-driven Effects switch off.
- **Time scale**: how fast engine time passes, used to slow down, pause or step through motion (`timeControl()`). While time is paused nothing that moves is drawn, Jumps and drags included, until `resume()` or `step()`.

Promises such as `setTarget()` resolve `{ finished: true }` at Rest, or `{ finished: false }` when interrupted. They never reject. `atRest` reads whether a Spring, or a whole Group, is at Rest now; the `rest` event fires as it comes to Rest.

Invalid input throws a `RangeError` or `TypeError` at the call, in production too, and changes nothing. The message names the option, the value received and what is valid.

| Input | Valid |
| --- | --- |
| A value, Target, Jump, Shift or velocity | Any finite number |
| `duration` (in seconds), `stiffness`, `damping`, `mass`, `restDistance`, `restSpeed` | A finite number above 0 |
| `bounce` | Between -1 and 1, both excluded |
| A Preset | `'snappy'`, `'smooth'`, `'bouncy'` or `'gentle'` |

For a change with no motion, call `jump()`: `duration: 0` throws. In the React hooks these errors throw inside React, so a `NaN` target unmounts the tree up to the nearest error boundary.

## Examples

### `@buttery-ui/motion`: a spring, drawn

```ts
import { derive, draw, spring } from '@buttery-ui/motion';

const x = spring(0, 'snappy');
const fade = derive({ x }, ({ x }) => 1 - Math.min(Math.abs(x.velocity) / 4000, 0.5));

const stop = draw(card, { x, fade }, ({ x, fade }) => ({
  transform: `translateX(${x.value}px)`,
  opacity: fade.value,
}));

button.onclick = async () => {
  // Click again mid-flight: it Retargets from where it is, at the speed it has.
  const { finished } = await x.setTarget(x.target === 0 ? 300 : 0);
  if (finished) console.log('at Rest');
};
```

`draw()` writes at most once per frame, and only the properties that changed. Call `stop()` to release everything. For canvas, SVG attributes or anything else, use `onFrame()`.

`derive()`, `draw()` and `onFrame()` accept any `Source`, an object with a `value` and a `velocity`. But only Springs and Derived values trigger a redraw: a Source of your own is read only when one of those beside it moves. To have a number of your own followed, put it in a Spring and `jump()` it.

#### When a callback throws

A callback that throws affects only itself. In a frame, every Spring, listener and draw still runs, then the first error is thrown from the frame, so it reaches the console and your error reporting. Later errors in the same frame aren't reported until you fix the first. A `draw()` or `onFrame()` callback that threw isn't retried: it runs again when one of its sources next moves.

Outside a frame, such as in a listener called by `jump()` or `setTarget()`, every listener runs and the change completes, with its `rest` event and promises. Then your call throws the first error. An error in the first run of `draw()` or `onFrame()`, as you create it, is thrown to you too.

### `@buttery-ui/motion/gestures`: drag, throw, Snap points

```ts
import { draw, group } from '@buttery-ui/motion';
import { draggable } from '@buttery-ui/motion/gestures';

// A window that docks in a corner of a 600×400 area: the one its Release heads for,
// or the next one along for a Flick. Press it mid-flight to Catch it.
const pos = group({ x: 0, y: 0 }, 'bouncy');
draw(win, pos.springs, ({ x, y }) => ({ transform: `translate(${x.value}px, ${y.value}px)` }));
// Without this, the browser takes a touch drag over to scroll the page, which cancels it.
// To drag along x only use 'pan-y', along y only 'pan-x': the other way still scrolls.
win.style.touchAction = 'none';
const drag = draggable(win, { ...pos.springs, snapPoints: { x: [0, 600], y: [0, 400] } });
// Later: drag.dispose();
```

When the bounds or Snap points depend on layout, change them with `setBounds()` and `setSnapPoints()` instead of recreating the draggable. They take the same shapes as the options, copy what you pass, and apply from the next press. A Coast already in flight keeps its bounds. The draggable never moves the element by itself: if the element rests somewhere that is no longer valid, retarget its Spring.

```ts
// The same window, docking in the corners of an area that resizes.
const corners = () => ({ x: [0, area.clientWidth - win.offsetWidth], y: [0, area.clientHeight - win.offsetHeight] });
new ResizeObserver(() => {
  const { x, y } = corners();
  // The corner it is docked in, or heading for: the near one (0) or the far one.
  const docked = { x: pos.target.x === 0 ? 0 : x[1], y: pos.target.y === 0 ? 0 : y[1] };
  drag.setSnapPoints({ x, y });
  // Keep it docked there as the area resizes: the draggable leaves that to you.
  pos.setTarget(docked);
}).observe(area);
```

For your own drag logic, `gesture()` reports press, Catch, drag, Release and cancel, with velocity. A mouse or pen button lifted where the element can't see it ends the gesture as a cancel, and only the click that ends a real drag is kept from the content: one from the keyboard always reaches it. `selectSnapPoint()`, `rubberBand()` and `projection()` are the same math `draggable()` uses.

#### Effects during a drag

A drag is a series of Jumps, and a Jump has zero velocity. So `tilt()` and `stretch()` stay neutral while the Spring that drives them is dragged. Drive the Effect with a second Spring that chases the dragged one:

```ts
import { draw, spring, tilt } from '@buttery-ui/motion';
import { draggable } from '@buttery-ui/motion/gestures';

const x = spring(0); // the card's position, exactly under the pointer
const chase = spring(0, 'snappy'); // follows x a little behind, so it has a velocity
x.on('change', ({ value }) => chase.setTarget(value));
const lean = tilt(chase);
draw(card, { x, lean }, ({ x, lean }) => ({
  transform: `translateX(${x.value}px) rotate(${lean.value}deg)`,
}));
card.style.touchAction = 'pan-y';
draggable(card, { x });
```

The card leans while it is dragged, and settles flat when it is held still or comes to Rest.

### `@buttery-ui/motion/layout`: follow measured layout

```ts
import { draw } from '@buttery-ui/motion';
import { autoSize, layout } from '@buttery-ui/motion/layout';

// A panel that springs open to its content's height, and back to 0.
const size = autoSize(panel.firstElementChild as HTMLElement, 'snappy');
// Never below 0: a setting with some bounce carries a collapse past it, and CSS ignores a negative size.
draw(panel, { height: size.height }, ({ height }) => ({ height: `${Math.max(0, height.value)}px` }));
toggle.onclick = () => {
  if (size.expanded) size.collapse();
  else size.expand();
  // Collapsed content is only clipped. `inert` keeps Tab and screen readers out of it.
  panel.inert = !size.expanded;
};

// A card that springs from where it was to where a DOM change put it.
const item = layout(card);
item.snapshot();
list.prepend(newCard);
item.play(); // a change while it still moves is a Shift: no jump

// Its Layout delta is drawn from creation: drive it directly, e.g. to hold a dragged card
// under the pointer, then spring it back to its Layout box.
item.delta.springs.x.jump(pointerX - startX);
item.delta.setTarget({ x: 0, y: 0 });
```

The default setting, `'smooth'`, has some bounce, so keep the `Math.max(0, …)` in what you draw: without it the panel sticks at its last positive height while the Spring is below 0. A panel that starts collapsed (`expanded: false`) needs `inert` from the start.

`draw()` and `layout()` write the inline `transform`. A CSS animation or transition on the individual `scale`, `translate` or `rotate` properties still applies: it combines with that `transform` (the browser applies `translate`, then `rotate`, then `scale`, then `transform`). During a Layout animation `transform-origin` is `0 0`, so an animated `scale` scales the spring's translate too.

`layout()` ignores scrolling: scrolling the page, or a container the element sits in, between `snapshot()` and `play()` plays no motion, and with a real layout change only that change is animated. At each measurement it sums the scroll offsets of the page and of every ancestor (one that doesn't scroll adds 0), up to a `position: fixed` element; an absolutely positioned element is followed to its `offsetParent`, so a container between it and the element it is placed in doesn't count. `box` is still the viewport box measured last: where the element is on screen, which a scroll moves. Known limitations: a `position: sticky` element really moves within its container while stuck, so a scroll while it is stuck plays as a layout change; and an ancestor with a `transform`, `filter` or `contain` becomes the containing block of an absolute or fixed element inside it, which `layout()` doesn't account for (e.g. a `fixed` element inside a transformed ancestor scrolls with the page, but is treated as fixed).

### `@buttery-ui/motion/react`: hooks

A thin layer over the public API: `useSpring`, `useGroup`, `useDerive`, `useDraw`, `useLayout`, `usePresence`, `useReducedMotion` and `MotionProvider`. Each hook keeps its Spring, Group or Derived value for the component's life (the same instance on every render, Strict Mode included) and cleans up on unmount. Motion never re-renders: `useDraw()` writes styles outside React's render cycle, as `draw()` does.

```tsx
import { useDerive, useDraw, useReducedMotion, useSpring } from '@buttery-ui/motion/react';

function Drawer({ open }: { open: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  // A new `open` Retargets from where it is, keeping its velocity: toggle it mid-flight freely.
  const x = useSpring(open ? 0 : -320, 'snappy');
  const shade = useDerive({ x }, ({ x }) => 1 + x.value / 320);
  useDraw(ref, { x, shade }, ({ x, shade }) =>
    reduced ? { opacity: shade.value } : { transform: `translateX(${x.value}px)` },
  );
  return <nav ref={ref} />;
}
```

- `useSpring(target, setting?, options?)` and `useGroup(targets, setting?, options?)` start at Rest at their targets. When a render passes a different target, the Spring (or only the Group members whose target changed) Retargets. A different setting is taken mid-flight with no jump; an equal setting written as a new object is no change. They can still be driven directly (`setTarget`, `jump`, `coast`, `draggable()`): a Spring or Group member moved directly stays where it is, or keeps moving, until its own target prop changes. Options, and a Group's keys, are read on first render. Unmounting stops them where they are, and a pending move resolves `{ finished: false }`.
- `useDerive(sources, fn)` uses the latest `fn` whenever it recomputes, and is disposed on unmount. It recomputes only when a source moves: when only a prop that `fn` uses changes, the value stays as it was until then. Use that prop in `useDraw`'s `fn` instead, which runs after every commit. Its sources are read on first render.
- `useDraw(ref, sources, fn)` draws at once, at most once per frame a source moved, and again after every commit, so `fn` can use props and state. A property `fn` no longer returns is removed. It stops on unmount.
- Reduced motion is one engine-wide setting, meant to be set once at the app root. `MotionProvider`'s `reducedMotion` prop (`true`, `false`, `'system'` or a `MotionPreference`) calls `setReducedMotion` for the whole engine once the provider mounts and whenever the prop changes, and puts the engine back to `'system'` (the default) when the provider unmounts. Leave the prop out to leave the engine setting alone. Springs read it from their next Target, so an in-app switch applies to Springs already on screen. `useReducedMotion()` reports the engine-wide value and re-renders when a provider changes it or the OS preference changes.
- `MotionProvider`'s `scheduler` prop applies to the hooks in its subtree; nested providers inherit it unless they set their own.

#### Server rendering

`useDraw()` doesn't run on a server, so the HTML has no motion styles: a closed drawer would show until hydration. Set the starting style by hand, to what `fn` returns at Rest:

```tsx
function Drawer({ open }: { open: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const x = useSpring(open ? 0 : -320, 'snappy');
  useDraw(ref, { x }, ({ x }) => ({ transform: `translateX(${x.value}px)` }));
  return <nav ref={ref} style={{ transform: `translateX(${open ? 0 : -320}px)` }} />;
}
```

After hydration `useDraw()` writes over it at every commit, before the browser paints, so it causes no jump when `open` changes.

#### Layout animation and Presence

`useLayout(ref, setting?, options?)` is `layout()` with no manual snapshot: it measures the element after every commit and springs any change in its Layout box from the last commit. The first commit only measures. A change mid-animation is a Shift, so rapid re-renders never jump; scrolling, then a re-render that changes no layout, plays nothing.

```tsx
import { useLayout } from '@buttery-ui/motion/react';

function Item({ label }: { label: string }) {
  const ref = useRef<HTMLLIElement>(null);
  useLayout(ref, 'snappy');
  return <li ref={ref}>{label}</li>;
}
// Reorder the list: every Item re-renders and springs to its new place.
```

It only sees changes between its own component's commits: a layout change made by another component's render is animated at this component's next commit. A changed setting is taken mid-flight; on unmount it stops and restores the element's own `transform`.

`useLayout` and a `useDraw` that returns a `transform` can't share an element: both write its `transform`, so the Layout animation is overwritten. Use a wrapper element:

```tsx
function Card({ raised }: { raised: boolean }) {
  const place = useRef<HTMLLIElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const scale = useSpring(raised ? 1.05 : 1);
  useLayout(place);
  useDraw(card, { scale }, ({ scale }) => ({ transform: `scale(${scale.value})` }));
  return (
    <li ref={place}>
      <div ref={card} />
    </li>
  );
}
```

`usePresence(open, springs)` keeps a subtree mounted while its exit motion runs (Presence). It returns `true` while `open`, and after `open` turns `false` until every Spring in `springs` (each member of a Group) is at Rest at the last Target it was sent to; then the component re-renders once and it returns `false`. It only waits: drive the exit from the same `open`. Opening again mid-exit keeps the subtree mounted, and `useSpring` Retargets from where it is, keeping its velocity.

```tsx
import { useDraw, usePresence, useSpring } from '@buttery-ui/motion/react';

function Sheet({ open }: { open: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const y = useSpring(open ? 0 : 100, 'snappy');
  const present = usePresence(open, [y]);
  useDraw(ref, { y }, ({ y }) => ({ transform: `translateY(${y.value}%)` }));
  return present ? <div ref={ref} className="sheet" /> : null;
}
```

When an exit ends:

- An exit Retargeted midway ends at its new Target.
- A Catch holds the element on screen, and so does a drag: being stopped on the way is not arriving. This works with `draggable()`, and with `gesture()` and `jump()`.
- `open` stays the source of truth. A Release that settles the element open while `open` is `false` unmounts it on arrival, so set `open` from `settle`.
- A Jump to the Target is no arrival either. To cut an exit short, call `setTarget()` there after the Jump.
- An element released mid-exit with nowhere to go (no Snap points and no velocity) stays mounted where it was left, until you move it or open it.
- An exit with nowhere to move, or an instant one in Reduced motion, unmounts at the frame after `open` turns `false`. Springs may start moving in any effect of that commit.

A sheet that can be caught and dragged, while it closes too:

```tsx
import { draggable } from '@buttery-ui/motion/gestures';
import { useDraw, usePresence, useSpring } from '@buttery-ui/motion/react';

const HEIGHT = 400;

// `setOpen` is the setter of the `useState` that holds `open`.
function DragSheet({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const y = useSpring(open ? 0 : HEIGHT, 'snappy');
  const present = usePresence(open, [y]);
  useDraw(ref, { y }, ({ y }) => ({ transform: `translateY(${y.value}px)` }));
  useEffect(() => {
    if (!present) return;
    const drag = draggable(ref.current!, { y, snapPoints: { y: [0, HEIGHT] } });
    // `target` is the Snap point it was released toward.
    drag.on('settle', () => setOpen(y.target === 0));
    return drag.dispose;
  }, [present, y, setOpen]);
  return present ? <div ref={ref} className="sheet" style={{ height: HEIGHT, touchAction: 'none' }} /> : null;
}
```

Neither hook re-renders per frame.

Component tests pass a test scheduler through the provider:

```tsx
const scheduler = createTestScheduler();
render(
  <MotionProvider scheduler={scheduler}>
    <Drawer open />
  </MotionProvider>,
);
act(() => scheduler.advance(1000));
```

The core, gestures and layout entries never import React. Outside React, set Reduced motion once for the whole engine with `setReducedMotion()`.

### Testing without real time

Every Spring takes a `scheduler`. `createTestScheduler()` moves only when you advance it, in virtual time, and runs in plain Node with no DOM:

```ts
import { createTestScheduler, spring } from '@buttery-ui/motion';

const scheduler = createTestScheduler();
const x = spring(0, 'smooth', { scheduler });
const toRest = x.setTarget(100);
scheduler.advance(1000);
await toRest; // { finished: true }, x.value === 100
```

If a `draw()` callback or a listener throws, `frame()` and `advance()` throw its error, so the test fails. `frame()` finishes the frame first; `advance()` stops after that frame.

## Performance

A few hundred moving elements need no special care. With more, what you write and where matters more than the spring math:

1. **Use one `draw()` per element, returning a `transform` string.** Give it every Spring the element needs, rather than a `draw()` for each: with 5 Springs per element, one `draw()` each cost 18–26% more library JavaScript (measured writing CSS variables).
2. **Prefer `transform` to CSS variables when many elements move.** Most of the cost of a CSS variable is not in the library: the browser recalculates styles for every element whose variable changed. At 2,000 elements the library's own time was about the same, but the frame rate fell from 119 to 79 fps.
3. **Past about 2,000 moving elements, draw to a `<canvas>` with `onFrame()`.** With 5 Springs per element, the DOM fell below 120 fps sooner, between 1,000 and 2,000.

```ts
import { draw, onFrame, spring } from '@buttery-ui/motion';

// One draw() for everything that moves this card.
const x = spring(0);
const scale = spring(1);
draw(card, { x, scale }, ({ x, scale }) => ({
  transform: `translateX(${x.value}px) scale(${scale.value})`,
}));

// Thousands of dots: one onFrame() that follows every Spring and paints them all.
const dots = Array.from({ length: 5000 }, () => ({ x: spring(0), y: spring(0) }));
const sources = Object.fromEntries(dots.flatMap(({ x, y }, i) => [[`x${i}`, x], [`y${i}`, y]]));
const context = canvas.getContext('2d')!;
onFrame(sources, () => {
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const { x, y } of dots) context.fillRect(x.value, y.value, 4, 4);
});
```

Frame rate and JavaScript time per frame. Every element keeps getting new Targets, so about three in four move at any moment:

| Elements | Springs each | `transform`     | CSS variables   | Canvas          |
| -------- | ------------ | --------------- | --------------- | --------------- |
| 1,000    | 1            | 120 fps, 1.0 ms | 120 fps, 0.8 ms | 120 fps, 0.7 ms |
| 2,000    | 1            | 119 fps, 2.0 ms | 79 fps, 1.7 ms  | 120 fps, 0.9 ms |
| 4,000    | 1            | 66 fps, 4.6 ms  | 39 fps, 4.0 ms  | 120 fps, 1.1 ms |
| 1,000    | 5            | 120 fps, 1.8 ms | 108 fps, 2.6 ms | 120 fps, 1.2 ms |
| 2,000    | 5            | 98 fps, 3.7 ms  | 53 fps, 5.6 ms  | 120 fps, 1.2 ms |
| 4,000    | 5            | 44 fps, 8.9 ms  | 26 fps, 12.7 ms | 120 fps, 1.7 ms |

Measured on an Apple M4 Pro, on battery, in Chrome 158 with a 120 Hz display: medians of three runs. The JavaScript time is the library's, plus the painting for the canvas. Phones are slower, so expect to reach these limits with fewer elements. The canvas column reads its Springs directly in a frame loop of its own. `onFrame()` adds to that: with 5 Springs each, about 0.4 ms a frame at 2,000 elements and 1.5 ms at 8,000, measured separately in headless Chromium.

To measure your own changes to the engine, see the [performance ledger](https://github.com/danbernardi/buttery-ui/blob/main/packages/motion/bench/LEDGER.md) and the [stress page](https://github.com/danbernardi/buttery-ui/blob/main/packages/motion-stress/README.md).

## Size

Minified and brotlied, with all dependencies (there are none), measured by [size-limit](https://github.com/ai/size-limit) in CI against each budget. A build over budget fails.

| Import                                                   | Size    | Budget |
| -------------------------------------------------------- | ------- | ------ |
| `@buttery-ui/motion` (whole entry)                       | 4.37 kB | 4.4 kB |
| `@buttery-ui/motion/gestures` (whole entry)              | 2.13 kB | 2.2 kB |
| `import { autoSize } from '@buttery-ui/motion/layout'`   | 3.14 kB | 3.2 kB |
| `import { layout } from '@buttery-ui/motion/layout'`     | 4.18 kB | 4.2 kB |
| `@buttery-ui/motion/react` (whole entry, without React)  | 5.64 kB | 5.7 kB |

Each layout and React size includes the core it builds on. A bundler that tree-shakes ships only what you import.

## Docs in your editor

Every public export has TSDoc, with examples, so editors and coding agents can explain the API inline.

## Contributing: the speed rule

The engine must never get slower by accident. Two tools measure it, from the repo root:

```sh
pnpm motion:bench   # Node microbenchmark: cost per frame of Springs, draw(), Derived values and setTarget(), at 1k and 8k elements
pnpm motion:stress  # browser stress page on :4310: open it in a visible tab of your own Chrome
```

- **Every change to the engine source** runs `pnpm motion:bench` and puts the change against the committed baseline (the table it prints) in the PR description. A scenario more than 10% slower needs a stated reason.
- **A perf change** rebases onto the branch it merges into and re-runs the benchmark there and on the change, back to back, just before merging. In the same PR it adds its row to the ledger and refreshes the baseline (`pnpm motion:bench:baseline`). One that makes any scenario slower beyond the noise band is not merged.

The ledger, the noise band and the back-to-back commands are in [`bench/LEDGER.md`](https://github.com/danbernardi/buttery-ui/blob/main/packages/motion/bench/LEDGER.md); the stress page's workflow is in [`packages/motion-stress`](https://github.com/danbernardi/buttery-ui/blob/main/packages/motion-stress/README.md). The benchmark only reports: it never runs in CI.

## License

MIT
