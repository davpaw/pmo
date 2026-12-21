# Composed quality readiness

Observed during scheduler 8.25.8 and 8.25.9 verification on 2026-12-21. Preserve
these initial failures and distinguish them from subsequent diagnostic outcomes:

- The 8.25.8 complete ui-suite run reported a closed/navigated inspected target in
  the eight connected Chrome journeys, and an identity-refresh timeout while the
  actor remained unavailable in the mobile identity-change test. One serial run
  of those two unchanged files passed all four tests, including all eight real
  journeys and the mobile reconciliation and identity-change checks.
- The 8.25.9 complete ui-suite run reported CONNECTION_FAILED during the policy
  rollout. Other subchecks, including the scheduler journey, passed. A single
  unchanged rollout-file diagnostic passed all 107 checks, including the policy
  and scheduler journeys. Do not infer
  the cause from this error alone.

Local retained logs are `/tmp/scheduler-decisions-suite-tests.txt`,
`/tmp/scheduler-decisions-suite-browser-diagnostic.txt`,
`/tmp/scheduler-gate-suite-tests.txt` and
`/tmp/scheduler-gate-rollout-diagnostic.txt`. Required CI and full aggregate local
runs have their own outcomes; a focused pass does not erase an aggregate failure.

Requirements source for follow-up 6.1.107: diagnose the existing composed test
harness with bounded safe evidence that distinguishes browser lifecycle, session
refresh, connection readiness and product assertions. Correct only an evidenced
harness defect with a regression. Preserve the real launcher, independent actors,
all eight browser journeys, mobile identity clearing and all 34 role rollouts.
Do not skip failing roles, replace browser decisions with API writes, add
indefinite retries, blindly inflate timeouts or weaken authorization and receipt
checks. Product or server fixes require their own approved scope.

No visible UI, production behavior, credential, deployment or new application
service is requested. Use owned local test processes and ports. Run focused
regressions, the complete ui-suite package, full quality, PMO scope checks and
exact-head finish; record original failures and final outcomes with their limits.
This follow-up adds no scheduler prerequisite.

The additional 8.25.8 local aggregate also failed the mobile reconciliation file
at line 119: after a persisted `pageshow`, `connection.needsRefresh` was false
instead of true. The automatic single diagnostic retry passed the file, while
the group correctly remained failed. Required exact-head CI had passed; retain
both outcomes without assuming a cause. The complete local aggregate failed its
root and e2e groups; all 33 root smoke checks passed in this later run. A separate
6.1.108 report records the beta-extraction commit reproducibility failure.
