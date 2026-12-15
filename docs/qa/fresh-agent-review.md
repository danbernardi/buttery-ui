# Fresh-agent review

A QA step for releases of `@buttery-ui/motion`. LLMs are the library's primary consumer, so a
release is checked the way one meets it: a fresh agent session that knows nothing about the library
builds with it, using only what ships in the package (the README and the TSDoc in `src` and `dist`).

## When

Once per release, not per PR. Implementing tickets (with `/implement`, `/implement-spec` or by
hand) ends with a code review on each branch, as before.

1. PRs that change the package add a changeset. Work that doesn't touch the package (recipes,
   Storybook, the docs site) adds none, so it never reaches this step.
2. On main, Changesets opens or updates the "Version Packages" PR. The release workflow posts a
   comment on it with this checklist and the tier, picked from the pending changesets.
3. Merging that PR stages the version privately on npm. It stays private until a maintainer
   approves it.
4. Run the review at its tier between staging and approving.

## Tiers

| The release contains | Tier | What to run |
| --- | --- | --- |
| A minor or major changeset: new or changed public API, behavior or README | **Full** | Every step below: a new app and a review of the whole library |
| Patches that change public behavior or the docs | **Targeted** | Steps 1, 2 and 5, then a fresh session that checks only the changed APIs from the README and TSDoc, and step 4 if it applies |
| Patches with no public effect: internal refactors, performance, size | **Skip** | Nothing. The CI fresh-install smoke test (`pnpm motion:smoke`) covers it. Note the reason on the Version Packages PR |

The workflow can only tell minor from patch. With only patches, choose Targeted or Skip from the
changelog in the Version Packages PR.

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
5. Save the review outside the repo and link it from the Version Packages PR.

## Passing

- Every bug the session reports is either an app-side bug or filed in Linear (P-BRI-3).
- Every gap in the docs it reports is fixed before approval, or filed as a ticket.
- Workarounds listed for removal (step 4) are gone.

The first review, of 0.1.0, led to milestone M5.1 in Linear.
