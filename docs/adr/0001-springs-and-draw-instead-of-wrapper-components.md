# Springs and draw functions instead of wrapper components

The public API is plain **Springs** (`spring`, `group`, `derive`) whose values reach the screen through `draw(el, sources, fn)`. `fn` returns a style object, and the engine writes it once per element per frame, outside any framework's render cycle. We chose this over a declarative animate-to-state wrapper (`<motion.div animate={...}>`) because the library's value is in what such a wrapper hides: **Interruption**, gestures, and velocity as an input you design with (stretch, tilt). A wrapper would also tie the core to React, contradicting the framework-agnostic core. It would also make Buttery a weaker copy of Framer Motion instead of something different.

## Buttery elements: bind Springs, never name Targets

The thin layer foreseen below is **Buttery elements** (`<buttery.div>`, `<buttery.li>`… in the React entry), so everyday cases come close to Framer Motion in length without hiding the Spring:

```tsx
const { y, opacity } = useGroup({ y: open ? 0 : -100, opacity: open ? 1 : 0 }, 'snappy').springs;
const present = usePresence(open, [y, opacity], { initial: { y: 100, opacity: 0 } });
return present ? <buttery.div style={{ y: live`${y}%`, opacity }} /> : null;
```

The rules that keep this decision intact:

- A Buttery element's props take Springs, Derived values, `live` templates and plain values. It never takes `animate`, `initial` or `exit`: the Spring stays an object its caller owns, that state, a gesture, layout or another Spring can Retarget, Catch, Shift or read the velocity of. A `layout` prop is allowed, because it names no Target.
- A Buttery element writes through `draw()`, never re-rendering per frame. Values from Springs reach React only on the first render, for a correct first paint.
- `usePresence` may name **entry values** (`initial`): Jumps made when an element enters, skipped when it reopens mid-exit, where its Springs Retarget instead. It never names exit Targets: the exit is the Springs' Targets while closed, so each Target has one owner.
- Transform shorthands (`x`, `y`, `scale`, `rotate`…) and the `live` template belong to the core, so every framework binding and vanilla `draw()` share them.

**Positioning.** Retargeting with velocity kept is not the difference: Framer Motion does that too, and for plain state-to-state motion it stays more declarative. Buttery's edge is that a Spring is a value that state, gestures, layout and other Springs all drive with no handoff code ("Springs you can grab"), plus deterministic tests through the test scheduler, a framework-agnostic core and a small size. Buttery elements make simple cases short without hiding that object.

Considered and rejected: a plain template literal for units (frozen at render time), `[source, unit]` tuples (meaning by position only), unit helpers such as `percent(y)` (`live` covers them), `y.as('%')` (presentation API on the core Spring), an object-accepting `useSpring` (two return types; blurs ADR 0002), and `exit` on `usePresence` (two owners of one Target: which one wins depends on effect order).

## Consequences

- Simple "animate to this state" cases are still somewhat more verbose than in Framer Motion, especially an exit that differs from the entry. That's accepted; the declarative layer is Buttery elements plus `usePresence`, built only on the public API, never the core.
- Batching writes per element is the engine's job, so no consumer writes to the DOM once per spring per frame.
- The hooks (`useDraw`, `useLayout`…) stay as the lower level and keep taking a `RefObject`, so several of them share one ref; `useDraw` is the escape hatch for canvas and SVG attributes.
