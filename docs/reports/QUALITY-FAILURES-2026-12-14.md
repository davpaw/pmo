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
