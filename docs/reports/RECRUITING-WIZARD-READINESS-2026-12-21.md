# Recruiting browser readiness follow-up

Observed during refreshed Housing 8.14.33 full local quality on pushed head
`fdd2eb177a91521d9002dc662aa520045ecce8aa`:

- `packages/ui-recruiting/src/recruiting-wizards-browser.test.js:106` failed
  its package/campaign/target wizard journey after about 41.1 seconds.
- Error: `Browser did not settle`, from `browser-harness.js:42`, called by
  `runInChrome` at line 55 and the test at line 107.
- No assertion identified a specific wizard or layout defect. The failing stage
  beyond that timeout is not yet established; no root cause is claimed.
- The aggregate failed only the UI group. Its other seven groups and all 33
  smoke checks passed. The failed aggregate remains failed.
- The unchanged Recruiting code passed in the preceding 6.1.110 full local run,
  and the Housing head's remote UI and all 14 GitHub checks passed.
- A separate unchanged-head complete UI-group rerun passed, including this
  wizard case (about 33.5 seconds). Coverage/classification then passed for all
  1,051 files. This independent result does not erase the failed aggregate or
  establish the timeout root cause.

Diagnostic runtime logs are `/tmp/housing-33-full-refreshed.txt` and
`/tmp/housing-33-ui-rerun.txt`; these are local observations, not repository
inputs. Housing changes only ui-campus, its requirements document and its own
PMO fields. Recruiting is outside that implementation scope and remains unchanged.
This is distinct from 6.1.107's ui-suite launcher/identity/policy readiness scope.

Step 6.1.111 investigates the exact Chrome/page/probe lifecycle and failing
wizard stage, with bounded safe diagnostics. Preserve all real-browser wizard
completion, labels, keyboard, 320/1024px, language, direction and 200 percent text
assertions. Fix only an evidenced test-harness defect; do not add blind waits,
indefinite retries, skips or substitute API decisions. A production UI defect
requires its own approved scope and prototype under G-039 before coding.

No product UI, role authority, configuration, credential or deployment change
is planned. Run isolated repeated checks, the Recruiting package and complete UI
group on the same pushed head; retain failed and passing evidence separately.
Commit/push, open the implementation PR, update the owning PMO step and run its
scope/upstream/exact-head finish protocol before reporting delivery.

## Additional Scheduler Home observation

On unchanged pushed Scheduler Home head
`0316b7235e1c8531e1c171d49200edf55e604b35`, the full local run captured the
same `Browser did not settle` harness error in two other Recruiting journeys:

- `limits-browser.test.js:40` (approval limits), about 56.4 seconds.
- `pipeline-browser.test.js:40` (Pipeline and Start a campaign), about 51.2 seconds.
- Both stacks point to `browser-harness.js:42/55`; no failing layout or workflow
  assertion established a product defect. The wizard browser journey passed in
  this run (about 31.1 seconds).
- All 14 exact-head CI checks passed. The original local log is retained at
  `/tmp/scheduler-home-14-full.txt`; no aggregate success is claimed.

Include all three Recruiting browser journeys in the same lifecycle diagnosis.
Preserve their real controls, workflow completion and preference assertions;
this observation does not authorize product changes or blind timeout increases.
Independent complete UI-group rerun results will be recorded separately.
