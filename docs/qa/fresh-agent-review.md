# Fresh-agent review

A QA step for every release of `@buttery-ui/motion`. LLMs are the library's primary consumer, so
the release is checked the way one meets it: a fresh agent session that knows nothing about the
library builds with it, using only what ships in the package (the README and the TSDoc in `src`
and `dist`).

## When

Before approving a staged release. `scripts/stage-release.sh` stages the version privately on npm,
and it stays private until a maintainer approves it. Run this review in between.

## Steps

1. Pack the exact build that was staged: `pnpm motion:build && pnpm --filter @buttery-ui/motion pack`.
2. Create an app outside this repo (Vite, React and TypeScript work well) and install the tarball.
   The session must not be able to read this repo, its docs or Linear.
3. Start a fresh agent session in that app. Tell it nothing about the library beyond:

   > `@buttery-ui/motion` is installed. Learn it only from what ships in the package. Build a
   > proof of concept with several demos that use as much of its API as you can, then review the
   > library: strengths, gaps, bugs, and anything the docs didn't tell you that you needed.

4. If the release fixes problems found by an earlier review, also ask it to remove the workarounds
   that review's app needed, and confirm the demos still behave.
5. Save the review outside the repo and link it from the release ticket.

## Passing

- Every bug the session reports is either an app-side bug or filed in Linear (P-BRI-3).
- Every gap in the docs it reports is fixed before approval, or filed as a ticket.
- Workarounds listed for removal (step 4) are gone.

The first review, of 0.1.0, led to milestone M5.1 in Linear.
