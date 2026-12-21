# PostgreSQL reviewer-control readiness

Observed while verifying scheduler scope-only PR #1489. Run 50851762376 on
58bc9d8c passed all groups except e2e. The first attempt of
`packages/platform-server/src/browser-journeys.test.js` timed out waiting for the
Advisor academic-plan decision's approve control, after successful proposal
submission. Its unchanged diagnostic retry passed all 18 checks. The identical
source previously passed all checks in baseline repair PR #1481. This evidence
shows an intermittent readiness failure; it does not establish its cause.

Requirements for the follow-up: reproduce and diagnose the wait using safe
readiness/identity/status diagnostics. Distinguish an absent authorized action,
a failed read, stale identity, request failure and a screen that has not loaded.
Do not log bearer tokens, cookies, private source rows or whole response bodies.
Fix the identified synchronization or source defect, with a focused regression.
Preserve the real PostgreSQL fixture, independently published access and source
records, separate requester/reviewer identities, self-approval denial, MFA
refusal, owning-service execution, restart and replay assertions. Do not replace
browser decisions with API calls, add approvals, raise timeouts merely to hide
the defect, suppress the initial failure or rerun indefinitely until green.

Verification: all 18 real PostgreSQL browser checks, targeted readiness regression,
platform-server and dependent UI tests, full quality, PMO scope and exact-head
finish. Repeat the focused readiness case enough to exercise the identified race;
record both failed and passing runs. New production UI design or broader package
scope requires its own approved plan before editing. Existing local test identity,
connection and database setup are reused; no new configuration or deployment.
