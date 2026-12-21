# Scheduler confirmation regression coverage

Implementation source: supplemental requirements for step 8.25.11 and
`docs/plans/SCHEDULER-8.25.8-13.md`. This plan correction changes no design,
authority, prerequisite or production behavior.

The full local quality run on scheduler commit e12021ce found that the composed
34-role rollout test still calls `scheduler-propose` with the old assumptions-only
snapshot and expects it to submit immediately. The new confirmation flow correctly
rejects that stale contract with SCENARIO_CHANGED. The test belongs to ui-suite,
which is outside the step's existing package scope.

Add only `packages/ui-suite/src/rollout.test.js` to 8.25.11's explicit scope. After
this plan merges, update the scheduler journey to use the scheduler's canonical
current-result snapshot, stage the proposal, verify no proposal was created, then
explicitly confirm and retain the existing accepted-submission assertion. Preserve
all 34 role journeys, shared authorization checks and read-only boundaries. Do not
restore one-click submission, accept stale evidence or relax the new confirmation
checks to satisfy the old test.

Verification: the complete composed-role rollout test, scheduler package and
confirmation regressions, PMO scope/validation and full local quality. Preserve the
failed aggregate result in the owning step notes and PR. Implementation remains
in its own step worktree and PR #1486, stacked on baseline repair PR #1481. This
plan change does not authorize merging either implementation while checks fail.

The corrected-environment aggregate run passed root (738), PMO (395), entity,
release-tool, platform-server and domain groups before reaching browser tests.
The UI group failed only the scheduler rollout case described above. The owner restored Actions billing on 2026-12-21. Baseline repair PR #1481
merged as 15a1b05e after all required checks passed. This plan is refreshed onto
that main revision; its scope-only checks must pass before merge.
