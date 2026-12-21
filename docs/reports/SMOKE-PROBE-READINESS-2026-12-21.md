# Root smoke probe readiness

Observed 2026-12-21 during the additional full local quality run for step 6.1.105,
collected after PR #1494 merged with all required exact-head CI green. The
aggregate local run and its automatic retry failed `test/smoke.test.js` for
file-ingestion-manager, marketing-policy and marketing-workflow: no result block
was produced. Preserve that failure; a later successful run does not erase it.
The retained local log is `/tmp/postgres-review-final-full-quality.txt`.

This is the requirements source for follow-up 6.1.106. Diagnose readiness in the
existing root smoke harness before attributing a product defect. Preserve actual
browser rendering, escape-safety, overflow and route assertions. Distinguish
browser launch, module loading, probe completion and product assertion failures
with bounded, safe diagnostics. Fix only an evidenced harness defect; do not add
indefinite retries, blindly raise timeouts, skip surfaces or suppress initial
failures. Product changes, if needed, require their own approved module scope.

No UI change, new application service, credential or deployment is requested.
Use existing local Chrome and loopback preview servers. Keep other agents' ports
and browser profiles untouched. Run focused regression checks and the complete
root smoke file, then full repository quality and PMO scope/finish checks. Record
all results and their limits. This finding adds no scheduler prerequisite.
