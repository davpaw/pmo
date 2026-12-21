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

## Additional failed-read evidence

Scheduler run 50859101873 first returned 503 ACCESS_POLICY_CORRUPT from the
registration schedule read: the published access policy did not match its signed
receipt. Its diagnostic retry later timed out on registrar durable execution.
The same frozen source passed all 18 checks locally. Preserve strict receipt
verification; no corrupt policy may become authorized as a workaround.

The generated service-start questions are already answered by this session: the
task-owned PostgreSQL cluster is started by pg_ctl on an allocated loopback port,
and the existing openBrowser harness spawns and cleans up installed Chrome.
The existing HIGHERED_TEST_DATABASE_URL selects the isolated test cluster. These
are test tools, with no new application service or configuration introduced.

## Reproduced defects and corrections

The instrumented local registrar execution wait captured 355 responses, including
239 HTTP 429s, while its stored publication receipt matched. Fixture setup,
three browser identities and direct API assertions shared the unchanged real
120-request client bucket. Once exhausted, the assertion's polling added more
429s and no durable result could be observed. Direct assertions now traverse the
same real loopback proxy as the browser. One fixture-only 600ms request queue
stays below that limit, with margin for bootstrap calls. No production limit,
authorization check, retry policy or timeout changes.

Two deterministic worker tests fail on the original database bridge: a wake
without the current result returns nothing, and a response for another statement
is accepted. The shared flag previously meant only 'a reply completed'; a late
notify could wake the next call, and a missing reply did not break the connection.
Requests and replies now carry correlated identifiers. The wait checks this
request's completed identifier within the original deadline, and an absent or
mismatched response poisons the connection instead of returning another query's
rows. All policy receipt comparisons and cryptographic primitives are unchanged.
This fixes a demonstrated stale-read hazard; the historical CI receipt mismatch
is not claimed conclusively explained by its log alone.

The worker/transaction/strict-access/cleanup group passes 30 checks, with one
pre-existing conditional test skipped because pg is installed. The first paced
real PostgreSQL journey passes all 18 checks, including restart and replay.
Final verification also asserts zero HTTP 429s and a matching persisted policy
publication after restart. Readiness diagnostics contain only fixed route/method
categories, status codes, counts and a consistency boolean; their privacy test
passes. No credential, query string, private identifier or record body is logged.

Two earlier local runs also reported a macOS process-group cleanup EPERM. The
fixture now requests graceful closure of its owned browser through its existing
CDP connection before the unchanged owned-group fallback. The regression that
requires cleanup of an owned Node grandchild remains and passes.

Final focused verification: all 18 journey checks pass in about 95 seconds,
including zero 429 responses, persisted receipt consistency after restart and
clean teardown. This is the second successful paced/correlated journey. Full
local quality and exact final-head CI still gate merge; no completion on main
is claimed by the branch status alone.

The scope checker also required replacing the pre-existing computed driver import
in the edited worker. Its reviewed literal map retains PostgreSQL and fixture
adapters. New adapters require explicit registration; arbitrary inline module
source is rejected without being loaded or echoed. The timeout and credential-
redaction fixtures retain their original assertions through a named test adapter.
All 40 core/mapping checks and 38 migration/encryption/field-protection checks
pass, with only the existing installed-pg conditional case skipped. The scope
check passes with no import exemption or guard change.
