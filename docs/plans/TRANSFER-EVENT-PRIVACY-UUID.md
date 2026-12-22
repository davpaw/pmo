# Transfer-event privacy assertion: random UUID collision

During the full local quality run for Housing mobile 8.14.33 on pushed head
`d99e86759a78fa2146e3686c3b32b314d76020c3`, the existing platform test at
`packages/platform-server/src/registration-events.test.js:179` failed its
`/Northern|CS101|12|Ana/` assertion. Its emitted value was:

```json
{"refs":[{"type":"student","id":"S1"}],"payload":{"awaitingCredits":2,"workspaceId":"records","importId":"f3fb5e0c-df12-462c-928e-86d09e56c8db","cause":"import_published"}}
```

The numeric fixture credit value `12` occurs only within the allowed random
import identifier in this value. The preceding exact-shape assertion passed.
All 15 tests in this file passed in a separate, unchanged-source isolated run.
The original full run remains failed; an isolated retry does not erase it.
Local diagnostic logs: `/tmp/housing-33-full.txt` and
`/tmp/housing-33-transfer-isolated.txt` (runtime evidence, not repository inputs).

Step 6.1.110 must repair this test in its own worktree after this plan merges.
Keep exact allowed refs/payload assertions, existing read-role denial coverage,
and checks for institution, course, name and credit disclosure. Make the credit
check semantic or use an unambiguous test canary, and prove a leaking credit
value is rejected with a positive control. Include the captured UUID as a
regression without changing production ID generation. Do not modify production
code, change import/event contracts, weaken privacy requirements, add retries or
suppress a failed quality run. No configuration, credential or deployment change.

Run the focused file and full platform-server group, PMO checks, upstream
verification and exact-head finish. Record full local/CI outcomes honestly in
its implementation PR. This follow-up records an independent baseline fixture
issue; it does not change Housing implementation scope or evidence.


## Implementation evidence

The same assertion failed in Housing CI run 50956318295, platform job
157307792368, on allowed import UUID
`a540932a-a37e-4f9b-b770-044b84f12fa4`. Both local and CI emitted the exact
count-only payload; neither result is represented as passing. The original
Housing local run passed its other seven groups and all 33 smoke checks.

Step 6.1.110 extracts the existing exact refs/payload and nonnumeric leakage
assertions into one test helper, also requiring a nonempty string import ID.
The exact shape excludes credit fields rather than scanning numeric fragments
inside an allowed ID. Both captured UUIDs are deterministic regressions.
Positive controls add numeric/string credits, institution, course and name and
prove they still fail. Existing real import actor, repeat/evaluation and denied
read checks remain. No production source, import contract, ID generation,
authorization, UI, configuration or deployment is changed.

The focused file passes all 16 tests. Required package/full local quality,
pushed-head CI, upstream and finish checks remain pending before delivery.
