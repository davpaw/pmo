# Quality failure audit — 2026-12-14

The quality workflow is an aggregate gate: every required test group, browser group, build/validation and PMO minimum check must succeed. Guard and secret scanning do not establish that all tests pass. Owner merge bypass does not repair failed tests.

## Evidence

- Main after #1177 and #1179: https://github.com/davpaw/HigherEd/actions/runs/49294262887 (head 65a34da216a877acef1a64c1e641204aa30ec330). Build/validation, PMO, PMO minimum, release-tools and pmo-entity pass. Root, domain, UI and platform-server fail; e2e was still running at inspection.
- Earlier main: https://github.com/davpaw/HigherEd/actions/runs/49289798914 . The failure families below already appear before these two merges.
- PR runs: https://github.com/davpaw/HigherEd/actions/runs/49292795472 and https://github.com/davpaw/HigherEd/actions/runs/49293139820 .

## Confirmed failures and corrective work

1. Registry/manifest consistency: review-workspace is absent from synthetic showcase services, review-agent is absent from the expected agent registry, and review-workspace declares scope `domain`, outside the permitted student/institution/shared values. Reconcile the intended module and registry contracts, then verify root and domain tests.
2. Atlas plan mapping: UI epics 8.77, 8.79 and 8.81 do not identify exactly one package in their first step; root-app maps to both 8.4 and 8.78. These errors cascade through generator, route, lifecycle and committed-snapshot tests. Correct canonical mappings before regenerating derived artifacts.
3. Metadata provenance: pmo-persistence-metadata reports public metadata drift against source-lock.json. Review source hashes and schema descriptors before updating the lock; do not blindly regenerate it.
4. Platform policy: expected blocking obligation conflict is absent, a missing-fact issue is absent, and a finite exception returns deny rather than recommend_only. Establish intended semantics and identify introducing source changes before changing assertions.
5. Demo figures: the committed provost leave-behind differs from live journeys (including documents 0 versus 2). Determine whether the journey or generated artifact is wrong.
6. Browser/layout: Atlas challenge dialog fails the horizontal-overflow assertion; admissions, kernel rail, policy authoring and student Home checks also fail. Atlas passed locally on Mac Chrome but fails CI; the platform/layout cause is not yet established. Reproduce the CI viewport/text settings and preserve the accessibility assertion.

The Atlas workspace classification failure reported by the owner is fixed by #1177, and PMO tests pass with #1179. These fixes do not resolve the remaining groups. Some failures concern earlier Atlas work; they must not all be described as unrelated.

## PMO follow-up

Existing roadmap step 6.1.74 owns restoration of green quality. Diagnose introducing commits and intended behavior by group, then amend its scope before changes outside its declared modules. Preserve its requirement that tests are not skipped or weakened merely to obtain green. Step 6.1.75 separately proposes blocking unrelated merges while main is red; it is not implemented. This audit records findings only and does not claim either step complete.

## Repair implementation (step 6.1.74)

- Review domain scope was invalid from 5b01fc02 (#1042); review ownership/work units from a68439bf (#1048) also outgrew the showcase service and runtime parity assertions. The module now has institution scope, a registered synthetic answer, and explicitly unavailable computed live data. Pilot `ui-domain` parts use their own validated scope contract. Registry ownership remains distinct from executable runtimes; 1.5.8 tracks the pending review runtime, while shipped runtime definitions and all registry identities remain checked.
- Cross-package UI initiatives added after the original per-package Atlas invariant (8.77, 8.78, 8.79, 8.81) are explicitly classified separately. Canonical package epics, missing packages and accidental duplicate epics still fail validation. Their steps remain in the package plan overlay. Atlas is regenerated against the current Educator registration too.
- aeb51277 (#887) tightened institution metadata to include descendants, but the policy-simulation fixture retained false. Correcting this invalid fixture restores conflict, missing-fact and exception assertions without changing engine outcomes. The same commit delivered shared compact headers. Newer footer/preferences fixtures explicitly opt into the standard header; their Display-menu assertions are preserved. The older repair-branch menu-selector edits were superseded by those explicit fixtures and are removed.
- The policy editor from 1b06db37 (#639) submitted `metadata: null` for an empty optional editor. It now omits absent metadata, with a focused regression and the full independent-review browser journey.
- 7d8cc4a6 (#1147) introduced the Atlas dialog's unconstrained form grid; its track can now shrink at large text. The narrow-card wrapping introduced by 67d94554 (#1059) is strengthened to `anywhere`, and list indentation uses logical properties. Admissions and connected Home keep their 320px/200%/RTL assertions. The rail test from 4e7b6f27 (#1102) measures the layout viewport excluding a non-overlay vertical scrollbar, instead of assuming the full emulated window is usable layout width.
- The reviewed metadata lock retains 33 entities and unchanged persistence facts. Only source/content identities change for reviewed work-unit classifications/additions and the review module design; the drift checks remain enabled.
- fe76dbdb (#881) correctly hid admissions evidence outside the admissions office. Provost capture now records an undisclosed document count as null rather than asserting two documents or inventing zero. Local artifact capture uses the same synthetic policy draft, independent review and publish sequence as its test, never a production authorization bypass.
- The CI runner's diagnostic retry now leaves the group failed after any first-attempt failure; a regression verifies both the red result and execution of later files. All original test groups remain required by aggregate quality.

Local and CI verification results are recorded on the repair PR; this report does not substitute for a successful main run.
