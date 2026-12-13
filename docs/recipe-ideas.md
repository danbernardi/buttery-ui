# Recipe and demo ideas

A backlog of **Recipes** and demos for the docs portal, grouped by the engine feature each one shows off. v1 ships only a small proof of concept per engine feature. Revisit this list once the engine exists, based on what it actually provides. **[existing]** marks recipes already built in `src/components/`.

First picks for the portal once the engine lands: a, b, c, d, e, f, h, i, k, l, n, o, p.

## Interruption

- **a. Interrupt playground**: click anywhere and a dot springs there; click again mid-flight and its path bends with no kink. Draw velocity arrows. Upgrade of `src/lab/InterruptTest.tsx`. Best at a slow **Time scale**.
- **b. Preset race**: the four **Presets** side by side, with the same **Retarget** fired at all of them.

## Gestures, Projection, Snap points

- **c. Picture-in-picture window**: fling a floating video into any corner; **Projection** picks the corner.
- **d. Bottom Sheet** [existing]: grip drag, snap points, **Catch** mid-flight.
- **e. Carousel** [existing]: **Velocity handoff**, slide effects driven by velocity.
- **f. Swipe-to-dismiss stack**: Toast [existing], or a card-deck variant.
- **g. Pull to refresh**: a pure **Rubber band** demo.

## Effects (designing with velocity)

- **h. Slider** [existing], **Switch** [existing]: stretch.
- **i. Tilt cards**: a card tilts with drag velocity and settles flat.
- **j. Cursor follower**: a blob that stretches along its direction of travel.

## Derived values and many springs

- **k. Dock magnification**: each icon's scale is derived from pointer distance; dozens of springs at once.
- **l. Follow-the-leader trail**: each dot targets the previous dot's position, retargeting every frame.
- **m. Number ticker**: a value counting up with spring physics.

## Layout animation, autoSize, Shift

- **n. Accordion** [existing]: height follows content, rows spread apart with speed.
- **o. Tabs indicator** [existing].
- **p. Reorderable list / DragDrop** [existing]: **Shift** keeps motion going through reorders.
- Later (v2 layout): expanding card → detail view (shared element).

## Form-control micro-interactions [existing]

Checkbox, RadioGroup, Input, Button. Keep them, but give them less prominence in the portal than the demos above.
