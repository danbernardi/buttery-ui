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

| Change                            | PR                                                       | `springs`     | `draw`         | `derive-1`     | `derive-5`       | `setTarget-storm` | `draw-constant` |
| --------------------------------- | -------------------------------------------------------- | ------------- | -------------- | -------------- | ---------------- | ----------------- | --------------- |
| 0.2.0, starting point (µs, not %) | –                                                        | 55.0 / 445.8  | 450.2 / 3815.7 | 676.8 / 5842.3 | 1780.3 / 36045.9 | 180.5 / 1553.1    | –               |
| BRI-37: Sample once per frame     | [#23](https://github.com/danbernardi/buttery-ui/pull/23) | +1.7 / +2.9   | −18.8 / −22.0  | −14.1 / +7.6   | −19.0 / −8.5     | −15.0 / −5.4      | –               |
| BRI-38: Cache Reduced motion      | [#18](https://github.com/danbernardi/buttery-ui/pull/18) | +0.2 / +0.3   | +0.3 / +0.1    | −2.3 / −2.0    | −2.1 / −3.1      | +0.9 / +2.8       | –               |
| BRI-40: Cache CSS property names  | [#17](https://github.com/danbernardi/buttery-ui/pull/17) | +0.1 / +0.5   | −10.7 / −17.3  | −6.4 / −15.3   | −5.7 / −3.5      | +2.4 / −3.6       | –               |
| BRI-41: Draw jobs stay queued     | [#21](https://github.com/danbernardi/buttery-ui/pull/21) | −0.2 / −1.0   | −16.5 / −10.2  | −4.7 / +5.3    | −4.6 / −9.5      | +4.7 / +0.3       | –               |
| BRI-39: Watchers on the source    | [#20](https://github.com/danbernardi/buttery-ui/pull/20) | +4.6 / +5.0   | −12.7 / −10.8  | −10.9 / −24.6  | −13.8 / −41.0    | +2.2 / +3.7       | –               |
| BRI-42: Physics once per setting  | [#19](https://github.com/danbernardi/buttery-ui/pull/19) | +1.0 / −0.1   | −1.5 / −1.6    | +2.6 / +3.8    | +2.8 / +9.4      | −5.6 / −11.1      | –               |
| BRI-43: Constants once per curve  | [#22](https://github.com/danbernardi/buttery-ui/pull/22) | −19.1 / −24.2 | −5.2 / +2.6    | +1.3 / −0.3    | −2.6 / −5.0      | −9.7 / −6.2       | –               |
| BRI-45: Notify once per frame     | [#24](https://github.com/danbernardi/buttery-ui/pull/24) | +0.4 / +0.7   | +1.3 / +2.0    | −1.0 / −2.9    | −0.6 / −1.1      | +0.3 / +1.5       | –               |
| BRI-44: Compare before converting | [#25](https://github.com/danbernardi/buttery-ui/pull/25) | −5.1 / −0.8   | +3.0 / +2.7    | +2.0 / −1.1    | −3.7 / −2.1      | +0.8 / +1.2       | −27.4 / −30.0   |
| BRI-47: Lone transform fast path  | [#26](https://github.com/danbernardi/buttery-ui/pull/26) | −1.2 / +1.2   | −4.0 / −4.9    | −3.7 / −0.9    | −2.0 / −3.4      | +0.3 / −0.2       | +1.5 / +0.1     |

Two changes were **not merged**, so the engine does not include them and the row after each is measured
without it:

- BRI-45: no measurable gain, even in `derive-5`, the scenario it targets.
- BRI-47: its gain is within the noise band, and it needs a second write path in `draw()`.

`draw-constant` was added with BRI-44, so earlier rows have no value for it. Just before BRI-44 it took
430.2 / 4000.4 µs.

## Browser sweeps

One row per full sweep of the stress page (`packages/motion-stress`), next to what the Node
benchmark says about the same engine. Library JS is the median of three runs per point for
`92bde33`, and one run for 0.2.0. All at 5 layers, one `draw()` per element, a `transform` string.

| Engine                                             | Library JS, 1k  | Library JS, 8k  | Cost per element, 8k ÷ 1k | Node `draw`   | Node `derive-5` |
| -------------------------------------------------- | --------------- | --------------- | ------------------------- | ------------- | --------------- |
| 0.2.0 (`0.2.0-6da94ff`)                            | 2.72 ms         | 36.43 ms        | 1.67×                     | 450 / 3816 µs | 1780 / 36046 µs |
| BRI-48: every merged M5.2 change (`0.2.0-92bde33`) | 2.32 ms (−15%)  | 28.23 ms (−23%) | 1.52×                     | 221 / 1844 µs | 1000 / 12603 µs |
| **M5.2 target**                                    | ≤ 1.36 ms: fail | –               | ≤ 1.3×: fail              | –             | –               |

The Node numbers are the starting point and the current `bench/baseline.json`, as `1k / 8k`. They
halved while the browser gained 15–23%, because the benchmark's fake element makes a style write
free. In the browser, skipping the write removes about half of library JS at 8k.

What is left, from profiles at 1k, 4k and 8k in headless Chromium:

- **At 1k:** the largest single cost is `style.setProperty` (about 0.76 µs per element), then
  stepping the Springs and solving their curves. The hand-written tween, making the same writes,
  takes 0.9–1.2 ms for its whole frame, so the target leaves the engine 0.2–0.4 ms on top of that.
- **From 1k to 8k:** style writes and plain reads of a Spring grow, not the solver. Garbage
  collection is under 2% of the frame. The likely cause is memory: about 2.7 KB per moving
  Spring, so 1k elements with 5 layers already fill a 16 MB L2 cache. Not proven yet.

Follow-ups, one change each: BRI-57 (read each Spring once), BRI-58 (named style setters), BRI-59
(less memory per Spring). Five small changes prototyped together, including the first two, reached
about 2.0 ms at 1k and still grew about 1.4×, so BRI-57 and BRI-58 alone won't meet either target.

### Choosing an output

From the same sweep, on the machine named in `0.2.0-92bde33` (120 Hz display). One run per point.
Each cell is fps / library JS per frame.

| Elements × layers | `transform`, one `draw()` | CSS variables, one `draw()` | CSS variables, `draw()` per layer | Canvas (library + paint) |
| ----------------- | ------------------------- | --------------------------- | --------------------------------- | ------------------------ |
| 1k × 1            | 120 / 0.95 ms             | 120 / 0.92 ms               | 120 / 0.81 ms                     | 120 / 0.51 + 0.51 ms     |
| 2k × 1            | 120 / 2.10 ms             | 82 / 1.94 ms                | 81 / 1.89 ms                      | 120 / 0.35 + 0.74 ms     |
| 3k × 1            | 87 / 4.01 ms              | –                           | –                                 | 120 / 0.34 + 0.90 ms     |
| 4k × 1            | 69 / 4.92 ms              | 39 / 4.88 ms                | 39 / 4.58 ms                      | 120 / 0.41 + 0.97 ms     |
| 8k × 1            | 30 / 13.05 ms             | –                           | –                                 | 120 / 1.04 + 1.51 ms     |
| 1k × 5            | 120 / 2.16 ms             | 108 / 3.03 ms               | 100 / 3.66 ms                     | 120 / 0.77 + 0.59 ms     |
| 2k × 5            | 91 / 5.00 ms              | 52 / 6.84 ms                | 47 / 8.55 ms                      | 120 / 1.15 + 0.83 ms     |
| 3k × 5            | 54 / 9.25 ms              | –                           | –                                 | 120 / 1.61 + 1.06 ms     |
| 4k × 5            | 41 / 12.24 ms             | 24 / 16.31 ms               | 22 / 20.27 ms                     | 120 / 2.25 + 1.42 ms     |
| 8k × 5            | 18 / 28.23 ms             | –                           | –                                 | 94 / 5.14 + 4.07 ms      |

- **A `draw()` per layer** costs 21–25% more library JS than one per element at 5 layers, with the
  same CSS-variable output.
- **CSS variables** cost mostly browser time: at 2k × 1, library JS matches `transform` but the
  frame rate falls from 120 to 82. At 5 layers they also cost 33–40% more library JS.
- **`onFrame()` with a canvas** becomes the better choice where the DOM stops holding 120 fps:
  between 2k and 3k moving elements at 1 layer, and between 1k and 2k at 5 layers.
