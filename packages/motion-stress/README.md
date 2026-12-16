# @buttery-ui/motion-stress

A browser stress test for `@buttery-ui/motion`: how it scales with more animating elements (Q1),
and with more animations stacked on each element (Q2). Private: never published.

```sh
pnpm motion:stress       # from the repo root: builds motion and this page, serves it on :4310
pnpm motion:stress:dev   # the same, on Vite's dev server, for working on the page itself
```

Open http://localhost:4310 in Chrome, **in a visible tab of your own browser**. Background tabs
get no frames, and a tab driven by automation (a browser extension or DevTools Protocol client)
runs JavaScript several times slower, so numbers from one are not comparable.

It measures the built `packages/motion/dist`, so rebuild motion after changing it (both scripts
above do).

## What it measures

- **Library time.** Every Spring runs on an instrumented `scheduler` that times the library's one
  frame callback: Spring steps, Derived recomputes and `draw()` writes. Browser style, layout and
  paint come after it, and show in FPS and dropped frames instead.
- **Baseline engine.** A minimal fixed-duration tween making the same DOM writes, with no
  interruption physics, Rest detection or change detection. It is a floor, not an equivalent:
  "N× the baseline" is an upper bound on what optimization can recover.
- **Layers.** 1–5 are Springs (x, y, scale, rotate, opacity); 6–8 stack `stretch()` (two Derived
  values), `tilt()` and a custom `derive()` on top, all reading the x Spring.
- **Renderers and output.** DOM elements, one `<canvas>`, or none (Springs run, nothing reads
  them); one `draw()` per element or per layer; a `transform` string or CSS variables.
- **Motion patterns.** Continuous (each element retargets every 0.4–1.2 s), interrupt storm (a
  share of elements retargeted every frame, mostly mid-flight) and waves.

**Sweep** runs every element count × layer count with the settings on the left. Results are kept
in localStorage and add up across sweeps, so change one setting and sweep again to compare. From
the console:

```js
await stress.runSweep({ counts: [1000, 2000, 4000, 8000], layers: [1, 5, 8], warmup: 1, measure: 3 })
```

## Comparing branches: build tags and baselines

Every result is tagged with the code it measured, fixed when the page is built: `build`
(`branch@sha`, plus `+dirty` if `packages/motion/src` had uncommitted changes), `motionVersion`,
the **Machine** field's text and the time. When live results come from more than one build, the
charts tell them apart by build.

**Baselines** are reference runs committed to `baselines/*.json`. Each appears as a toggle above
the charts, and draws as a dashed line in the color of the live configuration it matches. To
compare a branch with `main`:

1. On `main`, run `pnpm motion:stress`, fill in **Machine**, and sweep.
2. **Download as baseline**, rename the file (e.g. `0.2.0-m4-pro.json`), set its `name` to match,
   and commit it to `baselines/`.
3. On the branch, run `pnpm motion:stress`, sweep the same points, and toggle the baseline on.

Only compare runs from the same machine, on the same power source. **Import JSON** adds a
baseline file, or a bare array from **Copy JSON** (such as results from the old
buttery-scratchpad page), to the live results.

## Caveats

- One run per point: treat differences under about 10% as noise, and repeat before concluding.
- `performance.now()` is coarsened to about 0.1 ms without cross-origin isolation, so per-frame
  times under about 0.5 ms are imprecise.
- Light loads run slower per unit: at low counts the CPU hasn't ramped up (and may be on
  efficiency cores), which inflates µs per Spring at 100–500 elements. Compare at 1k elements or
  more.
- Chrome's long-animation-frame API only reports frames over 50 ms, so the browser's own render
  time is mostly inferred from FPS against library time.
