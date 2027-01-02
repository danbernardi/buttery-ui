# Performance ledger

One row per perf change to the engine: what it changed, its PR, and how much faster or slower
each benchmark scenario got. It makes every gain traceable to a single change.

## Reading it

- Numbers come from `pnpm motion:bench`: the **median time of one frame** (for the storm, one
  frame plus a Retarget of every Spring), on the committed machine only. Lower is better.
- The first row holds absolute times in µs. Every later row holds the change in percent against
  the engine just before it: **negative is faster**. Each cell is `1k / 8k` elements.
- A change within the noise band (below) is written as is, but counts as no change.

| Scenario          | What one timed frame does                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `springs`         | N Springs step; nothing reads them.                                                                   |
| `draw`            | N Springs, each with one `draw()` returning a `transform` string.                                     |
| `draw-constant`   | N Springs, each with one `draw()` returning a changing `transform` and five values that never change. |
| `derive-1`        | N Springs, each with 1 Derived value, read by one `draw()`.                                           |
| `derive-5`        | N Springs, each with 5 Derived values, all read by one `draw()`.                                      |
| `setTarget-storm` | N Springs with a `{ duration, bounce }` setting: every one is retargeted, then the frame runs.        |

8k against 1k shows cost growing faster than the element count: 8× the elements should cost
about 8× the time.

## Noise band: ±10%

A scenario is **slower** or **faster** only when it moved by more than 10% either way.

Measured on the unchanged 0.2.0 engine (`fea2c6c`), Apple M4 Pro, macOS 15.6, on battery,
Node 22.18: the baseline run and two more right after it. The largest move was 9.5%
(`setTarget-storm/8k`); half the cells moved less than 3%. The 8k Derived and storm scenarios are
the noisiest.

| Scenario          | Baseline (µs)    | Run 2 (%)   | Run 3 (%)   |
| ----------------- | ---------------- | ----------- | ----------- |
| `springs`         | 55.0 / 445.8     | +0.3 / −1.9 | +0.1 / −2.1 |
| `draw`            | 450.2 / 3815.7   | +2.8 / +0.5 | +0.8 / −2.2 |
| `derive-1`        | 676.8 / 5842.3   | −6.9 / −4.3 | −6.4 / −0.8 |
| `derive-5`        | 1780.3 / 36045.9 | +2.0 / −6.1 | −2.2 / −6.0 |
| `setTarget-storm` | 180.5 / 1553.1   | −5.3 / −9.4 | −5.2 / −9.5 |

Each run already keeps the fastest of 5 rounds per scenario, each in a fresh process per
scenario file, after a full GC. Remeasure the band (and update this section and
`NOISE_BAND_PCT` in `paths.ts`) if the machine, the Node version or the benchmark changes.

**From 0.3.1 on**, the benchmark's Springs use `damping: 1e-12` instead of 0, which now throws. They take
the same path through the solver. The baseline and the noise band were not remeasured: on the unchanged
0.3.0 engine the scenarios moved by less than 10%.

## Measuring a change

The benchmark measures the built engine (`dist/`), and builds it first. It never runs in CI.

```sh
pnpm motion:bench            # run, and print the change against the committed baseline
pnpm motion:bench:baseline   # run, and make this run the committed baseline (bench/baseline.json)
```

Each run writes `bench/results/latest.json` (not committed) and prints a Markdown table to paste
into the PR description.

**Two checkouts, back to back** (how a perf ticket is measured before merging): run the branch it
merges into, then the candidate, one right after the other, on a quiet machine.

```sh
# in a checkout of the target branch (e.g. a worktree of feat/motion-m5.2-perf, after pnpm install)
BENCH_SAVE=/tmp/before.json pnpm motion:bench
# in the candidate's checkout
BENCH_AGAINST=/tmp/before.json pnpm motion:bench
```

`BENCH_SAVE` also writes the run to that path; `BENCH_AGAINST` compares against that run instead
of the baseline. Relative paths resolve from where you run pnpm. When a scenario lands just
outside the band, run both again: a real change repeats, noise doesn't.

Then, in the same PR, add the ledger row (the change against the target branch's run) and refresh
the baseline with `pnpm motion:bench:baseline`.

Only compare runs from the same machine on the same power source: the table warns when the
machine labels differ. `BENCH_MACHINE` overrides the label.

## Adding a scenario

Add a file to `bench/scenarios/` that calls `benchScenario({ name, setup })` (see
`bench/harness.ts`); helpers such as ever-moving Springs and a fake element are in
`bench/world.ts`. It runs at 1k and 8k elements, and shows as `new` until the baseline is
refreshed. Add it to the scenario table above and as a column of the ledger.

## Ledger

| Change                                 | PR                                                       | `springs`     | `draw`         | `derive-1`     | `derive-5`       | `setTarget-storm` | `draw-constant` |
| -------------------------------------- | -------------------------------------------------------- | ------------- | -------------- | -------------- | ---------------- | ----------------- | --------------- |
| 0.2.0, starting point (µs, not %)      | –                                                        | 55.0 / 445.8  | 450.2 / 3815.7 | 676.8 / 5842.3 | 1780.3 / 36045.9 | 180.5 / 1553.1    | –               |
| BRI-37: Sample once per frame          | [#23](https://github.com/danbernardi/buttery-ui/pull/23) | +1.7 / +2.9   | −18.8 / −22.0  | −14.1 / +7.6   | −19.0 / −8.5     | −15.0 / −5.4      | –               |
| BRI-38: Cache Reduced motion           | [#18](https://github.com/danbernardi/buttery-ui/pull/18) | +0.2 / +0.3   | +0.3 / +0.1    | −2.3 / −2.0    | −2.1 / −3.1      | +0.9 / +2.8       | –               |
| BRI-40: Cache CSS property names       | [#17](https://github.com/danbernardi/buttery-ui/pull/17) | +0.1 / +0.5   | −10.7 / −17.3  | −6.4 / −15.3   | −5.7 / −3.5      | +2.4 / −3.6       | –               |
| BRI-41: Draw jobs stay queued          | [#21](https://github.com/danbernardi/buttery-ui/pull/21) | −0.2 / −1.0   | −16.5 / −10.2  | −4.7 / +5.3    | −4.6 / −9.5      | +4.7 / +0.3       | –               |
| BRI-39: Watchers on the source         | [#20](https://github.com/danbernardi/buttery-ui/pull/20) | +4.6 / +5.0   | −12.7 / −10.8  | −10.9 / −24.6  | −13.8 / −41.0    | +2.2 / +3.7       | –               |
| BRI-42: Physics once per setting       | [#19](https://github.com/danbernardi/buttery-ui/pull/19) | +1.0 / −0.1   | −1.5 / −1.6    | +2.6 / +3.8    | +2.8 / +9.4      | −5.6 / −11.1      | –               |
| BRI-43: Constants once per curve       | [#22](https://github.com/danbernardi/buttery-ui/pull/22) | −19.1 / −24.2 | −5.2 / +2.6    | +1.3 / −0.3    | −2.6 / −5.0      | −9.7 / −6.2       | –               |
| BRI-45: Notify once per frame          | [#24](https://github.com/danbernardi/buttery-ui/pull/24) | +0.4 / +0.7   | +1.3 / +2.0    | −1.0 / −2.9    | −0.6 / −1.1      | +0.3 / +1.5       | –               |
| BRI-44: Compare before converting      | [#25](https://github.com/danbernardi/buttery-ui/pull/25) | −5.1 / −0.8   | +3.0 / +2.7    | +2.0 / −1.1    | −3.7 / −2.1      | +0.8 / +1.2       | −27.4 / −30.0   |
| BRI-47: Lone transform fast path       | [#26](https://github.com/danbernardi/buttery-ui/pull/26) | −1.2 / +1.2   | −4.0 / −4.9    | −3.7 / −0.9    | −2.0 / −3.4      | +0.3 / −0.2       | +1.5 / +0.1     |
| BRI-59: A Spring is one object (0.3.0) | [#27](https://github.com/danbernardi/buttery-ui/pull/27) | −53.6 / −46.5 | −32.5 / −38.9  | −22.9 / −28.2  | −15.0 / −29.8    | −57.6 / −55.2     | −27.0 / −33.1   |

Version 0.3.0 has every merged change up to and including BRI-59.

Two changes were **not merged**, so the engine does not include them and the row after each is measured
without it:

- BRI-45: no measurable gain, even in `derive-5`, the scenario it targets.
- BRI-47: its gain is within the noise band, and it needs a second write path in `draw()`.

`draw-constant` was added with BRI-44, so earlier rows have no value for it. Just before BRI-44 it took
430.2 / 4000.4 µs.

## Browser sweeps

Unlike the ledger above, these numbers come from the stress page (`packages/motion-stress`) in the
maintainer's own Chrome: one row per full sweep, next to what the Node benchmark said about the
same engine at the time. Library JS is the stress page's library time per frame, at 5 layers, one
`draw()` per element, a `transform` string.

For `92bde33` it is the median of three runs per point; 0.2.0 has one run. The committed baseline
holds only the first of the three (2.16 and 28.23 ms). Every run is in
`packages/motion-stress/sweeps/0.2.0-92bde33-full.json`.

For `0164287` it is the average of two runs (1.64 and 1.77 ms at 1k, 18.36 and 21.48 ms at 8k), both in
`packages/motion-stress/sweeps/0.2.0-0164287-full.json`; its baseline holds the first.

| Engine                                             | Library JS, 1k  | Library JS, 8k  | Cost per element, 8k ÷ 1k | Node `draw`   | Node `derive-5` |
| -------------------------------------------------- | --------------- | --------------- | ------------------------- | ------------- | --------------- |
| 0.2.0 (`0.2.0-6da94ff`)                            | 2.72 ms         | 36.43 ms        | 1.67×                     | 450 / 3816 µs | 1780 / 36046 µs |
| BRI-48: every merged M5.2 change (`0.2.0-92bde33`) | 2.32 ms (−15%)  | 28.23 ms (−23%) | 1.52×                     | 221 / 1844 µs | 1000 / 12603 µs |
| BRI-59: A Spring is one object (`0.2.0-0164287`)   | 1.70 ms (−37%)  | 19.92 ms (−45%) | 1.46×                     | 149 / 1144 µs | 927 / 10884 µs  |
| **M5.2 target**                                    | ≤ 1.36 ms: fail | –               | ≤ 1.3×: fail              | –             | –               |

Both fails are clear in every run. BRI-48's better scaling is not: its three runs gave 1.51×, 1.53× and
1.64×, against a single 1.67× for 0.2.0, which is within the stress page's noise.

The Node numbers are `1k / 8k`. Up to BRI-48 they fell by 44–65% while the browser gained 15–23%. One reason is
that the benchmark's fake element makes a style write free, while in the browser an engine patched
to skip the write took about half the library JS at 8k (13.5 against 26.4 ms, headless).

### What is left

From profiles and patched builds in headless Chromium, so read these as shares and differences, not
as numbers to compare with the table above. The same page measured 2.3–2.4 ms at 1k and 25–27 ms
at 8k there in the patched-build runs. The profiled runs grew only 1.2× from 1k to 8k, so they
show part of the growth, not all of it.

- **At 1k:** the largest single cost is `style.setProperty` (about 0.76 µs per element), then
  stepping the Springs and solving their curves. The baseline engine (the stress page's hand-written
  tween) took 0.9–1.2 ms for its whole frame, so the 1.36 ms target is close to that floor.
- **From 1k to 8k:** style writes, plain reads of a Spring and the page's own `transform` string
  building grow per element; the solver does not. Garbage collection is under 2% of the frame.
- **Likely cause of the growth, not proven:** memory. A moving Spring holds about 2.7 KB of heap and
  a `draw()` of 5 Springs about 2.5 KB (Node), so 1k elements with 5 layers take about 16 MB, the
  size of this chip's L2 cache.

Follow-ups, one change each: BRI-57 (read each Spring once), BRI-58 (named style setters), BRI-59
(less memory per Spring, since done: see below). BRI-57's change, a generic form of BRI-58's and three smaller ones, all
patched in together, reached about 2.0 ms at 1k and still grew about 1.4×, so BRI-57 and BRI-58
alone are not expected to meet either target.

### BRI-59: less memory per Spring

A Spring became one object with shared methods, instead of about 20 closures. The numbers here are from
headless Chromium at 5 layers, so compare them with each other, not with the sweep table. They are
medians of 5 interleaved rounds, a fresh browser each time, with ranges in brackets. BRI-59 was timed at
`f793edb`, before a tidy-up that changed no logic. Heap is Node 22, 40k moving Springs that nothing reads.

| Engine             | Heap per moving Spring | Library JS, 1k      | Library JS, 8k         | Cost per element, 8k ÷ 1k |
| ------------------ | ---------------------- | ------------------- | ---------------------- | ------------------------- |
| Before (`36c0b59`) | 2,685 B                | 2.41 ms (2.31–2.59) | 27.26 ms (26.80–27.75) | 1.39× (1.34–1.50)         |
| BRI-59             | 761 B                  | 1.92 ms (1.90–1.97) | 18.05 ms (17.75–18.11) | 1.16× (1.15–1.19)         |

**In the maintainer's own Chrome both targets are still missed** (see the sweep table). Against BRI-48,
library JS fell by 27% at 1k and 29% at 8k. Growth did not clearly change: 1.40× and 1.52× in two runs,
against 1.51× to 1.64× in three.

So the headless growth, 1.16×, did not carry over: headless runs can show whether a change is faster, but
not whether the growth target is met. Nor is memory per Spring shown to be the main cause of the growth.

About 112 B of the 761 keep each method the same function every time it is read (so
`x.setTarget === x.setTarget`), and are the difference from the prototype's 649 B. That is with only
`setTarget` used, as here: each other method used adds its own bound function.

### Choosing a renderer and output

Measured on the engine with every M5.2 change (`0cf3f34`), in the maintainer's own Chrome on the machine
named in the sweep file (120 Hz display). Medians of three rounds; every run is in
`packages/motion-stress/sweeps/0.2.0-0cf3f34-full.json`. Each cell is fps / library JS per frame.

| Elements × layers | `transform`, one `draw()` | CSS variables, one `draw()` | CSS variables, `draw()` per layer | Canvas (library + paint) |
| ----------------- | ------------------------- | --------------------------- | --------------------------------- | ------------------------ |
| 1k × 1            | 120 / 0.99 ms             | 120 / 0.80 ms               | 120 / 0.75 ms                     | 120 / 0.33 + 0.41 ms     |
| 2k × 1            | 119 / 1.97 ms             | 79 / 1.72 ms                | 80 / 1.62 ms                      | 120 / 0.22 + 0.67 ms     |
| 3k × 1            | 89 / 3.12 ms              | 53 / 2.85 ms                | 53 / 2.70 ms                      | 120 / 0.17 + 0.77 ms     |
| 4k × 1            | 66 / 4.61 ms              | 39 / 3.99 ms                | 39 / 3.78 ms                      | 120 / 0.21 + 0.88 ms     |
| 8k × 1            | 29 / 11.53 ms             | 18 / 9.73 ms                | 19 / 9.02 ms                      | 120 / 0.30 + 1.21 ms     |
| 1k × 5            | 120 / 1.75 ms             | 108 / 2.58 ms               | 102 / 3.05 ms                     | 120 / 0.57 + 0.59 ms     |
| 2k × 5            | 98 / 3.65 ms              | 53 / 5.61 ms                | 50 / 6.88 ms                      | 120 / 0.49 + 0.71 ms     |
| 3k × 5            | 62 / 6.20 ms              | 35 / 8.89 ms                | 32 / 11.16 ms                     | 120 / 0.61 + 0.83 ms     |
| 4k × 5            | 44 / 8.90 ms              | 26 / 12.72 ms               | 24 / 15.83 ms                     | 120 / 0.81 + 0.93 ms     |
| 8k × 5            | 21 / 20.95 ms             | 12 / 28.08 ms               | 11 / 34.19 ms                     | 120 / 1.78 + 1.46 ms     |

- **A `draw()` per layer** costs 18–26% more library JS than one per element at 5 layers, with the
  same CSS-variable output.
- **CSS variables** cost mostly browser time: at 2k × 1 they need slightly less library JS than
  `transform`, but the frame rate falls from 119 to 79. At 5 layers they also cost 34–54% more library JS.
- **A canvas** becomes the better choice where the DOM stops holding 120 fps. With `transform` that is
  between 2k and 3k elements at 1 layer, and between 1k and 2k at 5 layers. CSS variables fall
  short sooner: between 1k and 2k at 1 layer, and already at 1k at 5 layers.
- **The canvas figures are a best case for the library:** the stress page reads each Spring directly in its own
  frame loop, not through `onFrame()`, which also makes a Sample for every source. In headless Chromium,
  drawing one square per element, all JS per frame at 8k × 5 was 1.4 ms with direct reads and 2.9 ms with
  `onFrame()`; at 2k × 5, 0.3 and 0.7 ms.

At 1k × 5 and 8k × 5 with `transform`, these rounds gave 1.75 and 20.95 ms, or 1.50× growth in cost per
element: the same result as the BRI-59 sweep above (1.46×), on the same engine.
