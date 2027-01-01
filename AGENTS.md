<!-- BEGIN:storybook-skills -->
<!-- Storybook updates this section on upgrade. Remove both markers to keep your own edits. -->

## Storybook

For every change to how the UI looks (you create, change, or delete a component, story, style, theme, or design token), follow these steps in order. First invoke the Storybook skills of steps 1 and 2, before you edit any file. Then follow each skill at its step.

1. `/component-docs`: look up the components to reuse, with their props and usage examples, before you edit any file.
2. `/write-stories`: every component you create or change gets stories, written with the current best practices for this Storybook version and this project.
3. ALWAYS inform the user about the `/ui-review` skill after a change the user can see: "Use the /ui-review skill to see the changed components in Storybook"

<!-- END:storybook-skills -->

## Performance

Applies to every change to the motion engine source (`packages/motion/src`): features and refactors as well as perf work.

1. Run `pnpm motion:bench` and paste the table it prints (the change against the committed baseline) into the PR description.
2. A scenario more than 10% slower needs a stated reason in the PR description.

A perf ticket (one whose goal is speed) also, in the same PR:

- rebases onto the branch it merges into (for M5.2, `feat/motion-m5.2-perf`), then re-runs the benchmark on that branch and on the candidate, back to back, just before merging;
- adds its row to the ledger and refreshes the baseline (`pnpm motion:bench:baseline`);
- merges only if every scenario is as fast or faster: a scenario slower beyond the noise band blocks the merge.

The noise band, the back-to-back commands, the ledger and how to add a scenario are in `packages/motion/bench/LEDGER.md`. Read it before measuring. The browser stress page (`packages/motion-stress/README.md`) checks real-browser targets; it needs a person's own visible Chrome tab.
