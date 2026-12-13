# Springs and draw functions instead of wrapper components

The public API is plain **Springs** (`spring`, `group`, `derive`) whose values reach the screen through `draw(el, sources, fn)`. `fn` returns a style object, and the engine writes it once per element per frame, outside any framework's render cycle. We chose this over a declarative animate-to-state wrapper (`<motion.div animate={...}>`) because the library's value is in what such a wrapper hides: **Interruption**, gestures, and velocity as an input you design with (stretch, tilt). A wrapper would also tie the core to React, contradicting the framework-agnostic core. It would also make Buttery a weaker copy of Framer Motion instead of something different.

## Consequences

- Simple "animate to this state" cases are more verbose than in Framer Motion. That's accepted; a declarative layer (e.g. a React `<Presence>` or animate-to-state component) may come later, but only as a thin layer built on the public API, never as the core.
- Batching writes per element is the engine's job, so no consumer writes to the DOM once per spring per frame.
