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
## Repair investigation (2026-12-21)

The owner authorized the one-time plan-only admin merge of #1479 in the
conversation. That authorization does not waive checks for implementation PRs.
The approved design remains revision 1; no production UI changes in this repair.

Metadata review: compare the lock's last commit 7a316c32 against base 5a863044.
Only two source hashes and metadata identity changed; entity count, persistence
variants, persistence facts identity and dependencies are unchanged. Source diff:
8.16.10/c418ed19 registered academic policy-change; 8.10.16/de5acb17 added that
work unit's sections/enrollments requirements in beta-entities. Both are merged
features. The lock now acknowledges exactly these source identities. No source
facts, schemas, mappings or producer logic were changed to bless the drift.

The obsolete manifest entries came from editor rules deleted by 6.1.103; removal
preserves the original extraction classes for every remaining tracked file.

The completed PR run additionally reports existing out-of-scope UI/e2e failures:
connected-offer fixtures expired on December 20; student connected Home/Schedule
browser probes time out; suite journeys do not route a Theatre-major question;
and a PostgreSQL journey has access-setup/publication failures. These remain
visible failures. They need a separately scoped follow-up before full quality can
pass; this repair's modules do not authorize student/suite/platform source edits.

## Verified initial repairs

Upstream PMO PR #81 merged as bad31a84d5d566f42d6b1a44247cc91b5c4ad695.
Normalize literal examples already in test fixture prose before rendering, while
keeping the strict rendered-output leak detector unchanged. New positive cases
still detect actual placeholders in text, attributes and alongside normalized
prose. No historical plan source example or production UI was edited.

Host verification: all 397 PMO tests pass on Node 24.16 and on Node 24.0.0;
all 21 targeted manifest/extraction/persistence tests pass. Upstream's full 432
tests passed locally and CI on Node 20/22/24 before merge. PMO validation, scope,
diff and remote contribution-receipt checks pass. The full host root group also passes all 736 tests. Full quality and this step's completion remain blocked by
the additional student/suite/PostgreSQL failures; no completion is claimed.

## Expanded repairs after authorized plan-only merge #1482

The owner explicitly authorized #1482's plan-only merge on 2026-12-21. The repair
branch was rebased onto its merged scope, preserving all earlier source fixes and
evidence. No implementation merge or deployment exception was authorized.

- The connected acceptance test now fixes Date at its existing fixture time; the
  expired-offer cases remain. The failure began when the wall clock passed the
  fixture's December 20 deadline.
- Home's camera watcher reattaches the already authorized stream when an async
  record refresh replaces the live video element. It does not request another
  stream, send a photo or keep the camera running after navigation. A focused
  regression checks reattachment and stopping; the complete Home browser journey
  now passes at its existing widths/languages/directions/text sizes.
- The eight-role suite fixture hit the unchanged real client rate limit. Its
  request transport now supports opt-in pacing; this long journey uses 510ms
  spacing rather than raising the server limit or suppressing 429 responses.
  All eight journeys, including named and missing programs, pass.
- The PostgreSQL journey still verifies the exact persisted section and course
  identifiers through the API. Its browser check now follows the delivered class
  list (normalized course code CS101) rather than a no-longer-visible section id.
  All 18 real PostgreSQL browser checks pass against an isolated local instance,
  including independent approval, MFA refusal, execution, restart and replay.
- The Schedule links browser test opens Calendar through its actual visible
  button after the current screen loads, retaining its keyboard/detail/message/
  map assertions. It passes together with the Home browser journey.

These are behavior/test repairs to existing approved screens; no layout, label,
role, permission, gate, publication or sending authority was added. Full local
quality and exact pushed-head CI are being verified before this step is completed.

## Verification and delivery blockers

The complete local `npm test` run finished: root, pmo-entity, release-tools, PMO,
platform-server, domain and real browser/PostgreSQL groups passed. Its UI group
reported one governance live-test timeout at the unchanged 40-second limit.
That same test passed alone (about 18 seconds), and the entire UI group then
passed in a separate run. The first aggregate command remains failed in the
record; its failure was not suppressed and the timeout was not increased.
All 1041 test files are covered by scripts and assigned to exactly one CI group.

GitHub Actions jobs for the pushed repair head did not start (zero executed
steps). GitHub's check annotation says recent account payments failed or the
spending limit must be increased. No implementation merge is authorized while
required checks are unavailable. This step remains roadmap/in progress, with
committed work owned by draft PR #1481, until exact-head quality can be verified.
The scheduler read implementation is a separate review-only PR #1486 on this
ancestor; its successor steps remain subject to the PMO's delivery gates.

## Billing restored and review claim

The owner confirmed billing restored on 2026-12-21. Restarted Actions executes
jobs normally. On repair head 74142f68, PMO minimum, PMO/root/entity/release/UI/
domain/platform-server tests, build/validation, secret scan and upstream checks
pass; end-to-end is still running. Local end-to-end checks already passed. The
completion record is a review claim, and merge still waits for all required
checks on the final pushed head. Earlier failed runs remain part of this report.

## Restored CI Schedule regression

Run 50845164547 passed every group except end-to-end. That group failed only
Schedule links twice at the Ask draft assertion. At an explicit 1280px width,
the old test reproduces locally: it inspects the hidden intent-input while the
shell intentionally fills the visible Ask control. The test now verifies the
visible input value and focus at 390/1280px, retaining no-send and map assertions.
Viewport-tagged outcomes prevent a previous page result satisfying the next width.
All three focused real Chrome Schedule checks pass; no production code, assertion
requirement or timeout was weakened. Exact final-head CI remains required.
