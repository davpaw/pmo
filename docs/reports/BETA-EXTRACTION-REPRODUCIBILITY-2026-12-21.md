# Beta extraction reproducibility

Observed 2026-12-21 in the additional complete local quality run for scheduler
8.25.8. `scripts/extract-beta.test.js`, test “the real extraction is clean, whole
and the same every time”, passed the same-tree assertion but failed the following
same-initial-commit assertion at line 69. The two commit ids differed. Preserve
that result in `/tmp/scheduler-decisions-full-quality.txt`; do not infer a cause
from the differing ids alone. The exact-head required CI for PR #1498 passed.

Requirements source for follow-up 6.1.108: diagnose the project-specific
extraction/fixture metadata and make identical source extractions reproducible
under normal local and CI timing. Keep the same-tree and same-commit assertions,
clean output rules, one-initial-commit check, core-only filtering and credential
scan. Add an evidenced regression for the identified nondeterministic input. Do
not weaken assertions, replace compared results with constants or alter any
cryptographic primitive or protection.

No product UI, generic PMO source, credential, configuration or deployment is
requested. Limit changes to `scripts/extract-beta.mjs` and its existing test.
Verify the focused extraction file, full repository quality and PMO exact-head
scope/finish gates, retaining failed and passing evidence. This finding adds no
scheduler prerequisite.
