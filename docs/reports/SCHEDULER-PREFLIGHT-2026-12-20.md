# Scheduler preflight: quality blockers

Owner approved scheduler prototype revision 1 in the conversation on 2026-12-20.
Approval covers all five views. It remains valid; no additional design approval
is needed unless implementation visibly deviates.

Planning PR: https://github.com/davpaw/HigherEd/pull/1479
Quality run: https://github.com/davpaw/HigherEd/actions/runs/50726584209
Base commit: 5a863044. The PR changes only PMO plan data and scheduler design docs.

## Observed failures

- PMO and Node 24.0.0 minimum: `packages/pmo/src/views.test.js:25`,
  'every step and every module has a detail page', fails on 6.1.99. Its prose
  legitimately quotes JavaScript containing `undefined`, which the generic
  rendered-output leak detector treats as a placeholder. Reproduced on unchanged
  base with `node --test packages/pmo/src/views.test.js` (17 pass, 1 fail).
- Root beta extraction/manifest tests: `docs/beta-core-manifest.json` retains
  `.rules` and `.rules.md` entries after their deletion in 6.1.103; both match no
  tracked file. CI reports extraction and manifest assertions failing.
- Root persistence metadata test: public metadata differs from
  `packages/customer-onboarding/metadata/source-lock.json`. Reproduced on unchanged
  base with `node --test test/pmo-persistence-metadata.test.mjs`. The producer says
  'Public metadata drift; review source hashes and schema descriptors before
  updating source-lock.json'. Review semantic differences before regeneration;
  do not blindly bless the generated lock.

## Corrective requirements

Keep repair separate from scheduler implementation, with its own owning step,
worktree and PR. Remove obsolete manifest entries without restoring editor rules.
Compare generated onboarding metadata against reviewed sources, explain every
change and regenerate the source lock only if it still describes those sources.
The generic PMO render-test fix belongs upstream under G-033; contribute it there,
merge it and bring back a content-bound receipt before changing attached source.
Preserve a real placeholder-leak assertion while accepting literal quoted source
text; do not alter historical plan prose solely to make the test pass. Do not
skip tests, weaken checks, change branch protection or merge while quality fails.

Run manifest/extraction tests, persistence metadata tests, PMO views and full PMO
tests on Node 24 including 24.0.0, then full quality. Scheduler plan must merge
before any implementation starts. 8.25.10 is already complete; 8.25.12 still waits
on 8.14.33 and 8.25.13 still waits on 8.23.16. Preserve those dependencies.

## Additional baseline scope (proposed 2026-12-21)

The completed run 50727206008 exposes additional source ownership beyond the
three originally diagnosed failures. Extend 6.1.104 to ui-student, ui-suite,
platform-server and scripts/serve-platform.mjs before editing them. Correct stale
clocks in acceptance fixtures with explicit time control and keep expired-offer
coverage; do not simply remove the deadline assertion. Diagnose Home/Schedule
browser waits against current server records and retain keyboard/navigation
assertions. Preserve the program-detail read journey and authorized typed inputs,
rather than deleting the Theatre-major question. Reproduce the PostgreSQL setup
and schedule-read failures with independent identities and source publication;
keep denied-role and cross-subject cases. Backend/test repairs change no visible
design. A visible production redesign still requires a new G-039 prototype.

The initial 8.25.11 scope omitted its room-source owner and launcher. Existing
createScheduleReadHandlers lives in schedule-optimizer and is wired by
scripts/serve-platform.mjs; both must be in scope. Include shared read contracts,
validator wiring and the onboarding metadata lock affected by registry changes.
Use the actual service rooms, preserve fail-closed not-loaded behavior and never
add a second synthetic room list in the platform. This is a correction to the
plan prepared in #1479; implementation cannot start against the proposed scope
until this plan change is merged.
