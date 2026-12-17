# Proposal: `buttery.*` elements and the `live` template

Status: **idea, not planned yet.** Recorded during M6 · React (PR #14) for a planning agent to turn into an ADR 0001 amendment and tickets. It is meant to land in PR #14, before M7 ports the Recipes. Vocabulary follows `GLOSSARY.md`.

## Problem

The hooks in `@buttery-ui/motion/react` (`useSpring`, `useGroup`, `useDerive`, `useDraw`, `useLayout`, `usePresence`) work, but simple cases take 3–5× the code of Framer Motion. A Sheet that slides in and out:

```tsx
// Today (PR #14)
const ref = useRef<HTMLDivElement>(null);
const y = useSpring(open ? 0 : 100, 'snappy');
const present = usePresence(open, [y]);
useDraw(ref, { y }, ({ y }) => ({ transform: `translateY(${y.value}%)` }));
return present ? <div ref={ref} className="sheet" /> : null;

// Framer Motion
<AnimatePresence>
  {open && <motion.div className="sheet"
    initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} />}
</AnimatePresence>
```

Layout is worse: Framer Motion's `<motion.li layout>` is one prop; ours is a ref plus `useLayout(ref)`.

The extra code comes from four places:

1. A `useRef` and a `ref` on every animated element (ADR 0001 rules out wrapper components).
2. CSS strings written by hand (`translateY(${y.value}%)`): there are no transform shorthands.
3. Presence needs the exit twice: in the Spring's Target and in `usePresence`.
4. Group members reached through `.springs`.

ADR 0001 accepted this cost on purpose and left room for "a thin layer built on the public API" later. This proposal is that layer.

## Proposal

The form the user found clearest:

```tsx
function Sheet({ open }: { open: boolean }) {
  const { y, opacity } = useGroup({ y: open ? 0 : 100, opacity: open ? 1 : 0 }, 'snappy').springs;
  const present = usePresence(open, [y, opacity]);
  return present ? <buttery.div className="sheet" style={{ y: live`${y}%`, opacity }} /> : null;
}

function Item({ label }: { label: string }) {
  return <buttery.li layout="snappy">{label}</buttery.li>;
}
```

### 1. `buttery.*` elements

`<buttery.div>`, `<buttery.span>`, `<buttery.li>`… are plain HTML elements "buttered up" to show motion. Each one binds Springs to its styles through `draw()`.

- **Props take Springs, never Targets.** A `style` value may be a Spring, a Derived value, a `live` template or a plain value. Plain values pass through as normal React styles.
- **No `animate`, `initial` or `exit` props, ever.** That rule is what keeps ADR 0001's decision: the Spring stays an object the caller owns and can Retarget, Catch, Shift or read the velocity of, from state, a gesture (`draggable()`), layout or another Spring.
- **A `layout` prop is allowed** (`layout` or `layout="snappy"`). It binds the element to `useLayout` and names no Target.
- **No re-render per frame.** Writes go through `draw()`, at most once per element per frame, outside React.
- **No flash on first paint.** The first render writes the sources' current values as inline style, so server rendering and first paint are correct.
- **React entry only.** The core, gestures and layout entries stay free of React. The hooks stay as the lower level, and `useDraw` stays the escape hatch for anything a style object can't express (canvas, SVG attributes).

### 2. Transform shorthands

`x`, `y`, `scale`, `scaleX`, `scaleY`, `rotate`, `skewX`, `skewY` in a style object combine into one `transform`. Default units:

| Shorthand | Default unit |
|---|---|
| `x`, `y` (and `width`, `height` if supported) | `px` |
| `rotate`, `skewX`, `skewY` | `deg` |
| `scale`, `scaleX`, `scaleY`, `opacity` | none |

These belong in the core `draw()`, not only in `buttery.*`, so vanilla users get them too. Writing a full `transform` still works.

### 3. The `live` tagged template

`` live`${y}%` `` builds a string from sources every frame. It is used for units other than the default and for any CSS that mixes numbers and text:

```tsx
style={{ y: live`${y}%`, filter: live`blur(${blur}px)` }}
```

A tagged template receives the Spring objects themselves (not their values at render time), so it can rebuild the string from `.value` on every frame.

**Rule to document prominently:** no arithmetic inside `live`. `` live`${lift * 2}px` `` multiplies the Spring object at render time. Put the math in a Derived value: `const shadow = useDerive({ lift }, ({ lift }) => lift.value * 2)`.

### 4. Destructured Group members

`const { y, opacity } = useGroup(...).springs` already works on PR #14, and `usePresence(open, [y, opacity])` waits on the members. Examples and Recipes should use this form rather than `sheet.springs.y`.

## Alternatives considered

- **A plain template literal**, `` y: `${y}%` ``: it runs once at render time, giving a frozen string (or `"[object Object]%"`). Since `buttery.*` never re-renders per frame, the style would never change.
- **A `[source, unit]` tuple**, `y: [y, '%']`: compact, but its meaning comes only from position. Unclear to people and LLMs.
- **Unit helpers**, `percent(y)`, `deg(r)`: readable, but `live` covers them and every other mixed string with one mechanism.
- **`y.as('%')` on Spring:** adds API to the core for a presentation concern.
- **Overloading `useSpring` to accept an object and return a Group:** two return types under one name, and it blurs ADR 0002 (one Spring per number). Hooks should stay their core function with `use` in front.
- **Renaming `useGroup` to `useSprings`:** React Spring's `useSprings` means N springs for a list. **`useSpringGroup`:** breaks the match with core `group()` for little gain.
- **An animate-to-state wrapper like Framer Motion's `motion.div`:** rejected by ADR 0001. It hides Interruption, gestures and velocity, and would make Buttery a weaker copy of Framer Motion.

## Positioning

Retarget with velocity kept is not the difference: Framer Motion does that too. For plain state-to-state motion Framer Motion stays more declarative, especially when the exit differs from the enter. Buttery's edge is that a Spring is a value that state, gestures, layout and other Springs all drive with no handoff code ("Springs you can grab"). It also has deterministic tests through the test scheduler, a framework-agnostic core and a small size. `buttery.*` should make simple cases short without hiding that object.

## Related: rename the `Motion` type to `Sample`

The functions passed to `derive`, `draw`, `useDerive`, `useDraw` (and the proposed function form of `live`) receive, for each source, its value and velocity at the current frame. The exported type for that is `Motion` (`packages/motion/src/spring.ts`, exported from the core entry; `Samples<S>` in `src/source.ts` maps each key to it):

```ts
export interface Motion { value: number; velocity: number }
```

`GLOSSARY.md` (commit 91e195b, on the M5.2 branch) now calls this a **Sample** ("the position and velocity of a Spring or Derived value at one instant") and lists "motion" under _Avoid_. The code should follow the glossary:

- Rename the exported `Motion` to `Sample`. It is a breaking change to a public type, so ship a changeset, and consider keeping `Motion` as a deprecated alias for one minor version.
- `src/solver.ts` has its own internal `Motion` (`position`, `velocity`). Rename or keep it separate, so the two don't get confused.
- Update TSDoc, the README and `effects.ts`, `draw.ts` and `use-layout.ts`, which use the name.

**Convention decided with the user:** sample functions always take the object form and read samples as `s.name`, for one source or many. There is no single-source overload, and examples don't destructure (`({ x }) => x.value` reuses one name for the Spring and its Sample):

```tsx
const skew = useDerive({ x }, (s) => s.x.velocity / 100);
const dist = useDerive({ x, y }, (s) => Math.hypot(s.x.value, s.y.value));
```

With the rename, `s` reads as "Sample". The README and TSDoc on PR #14 still use the destructured style in about 25 places, which need rewriting to this form.

This depends on the glossary change reaching this branch (M5.2, or a cherry-pick of 91e195b). Whether it lands in M6 or as its own ticket is for planning.

## Open questions for planning

1. **How elements are created.** A Proxy (`buttery.anyTag`, like `motion.div`; familiar to LLMs) or a fixed set of HTML and SVG tags (simpler to type and tree-shake)? Also `buttery.create(Component)` for custom components?
2. **The name `live`.** `css` collides with Emotion and styled-components. Other candidates: `bind`.
3. **Exit different from enter** (slide in, fade out). Today this needs an effect that calls `setTarget` and `jump` by hand. Is a `<Presence>` component (allowed by ADR 0001) part of this work, or should it wait for the M7 Sheet and Toast ports?
4. **Callback refs.** Should `useDraw` and `useLayout` also return a callback ref, so that hook users drop `useRef` too?
5. **Accepting a Group directly** as a source: `useDraw(box, fn)`, `style={box}`?
6. **Reduced motion.** The engine-wide setting already applies through the Springs. Confirm `buttery.*` needs nothing extra.
7. **Size budget** for the React entry (4.1 kB today) and for `draw()` with shorthands (core is 2.91 / 3 kB).

## Next steps

1. Amend ADR 0001 with the rules in "Proposal".
2. Tickets in M6, landing in PR #14:
   - transform shorthands and `live` in the core `draw()`;
   - `buttery.*` elements in the React entry, which depend on the first ticket.
3. Update the README and TSDoc examples to this style, so M7 Recipes are written in it.
