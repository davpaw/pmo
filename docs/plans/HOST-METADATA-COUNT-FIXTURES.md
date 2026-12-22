# Refresh host metadata count fixtures

Observed 2026-12-21 while validating plan PR #1507, head dedcf4e6. Root CI run
50909083798 failed `test/pmo-persistence-browser.test.mjs` (lines 30 and 84) and
`test/pmo-persistence-metadata.test.mjs` (line 68): actual 26, expected 24.
The PMO entity job failed `test/pmo-entity-browser.test.mjs` (line 17): actual 37,
expected 35; its automatic diagnostic retry retained the same failure.

A read-only local `scanHigherEdEntities` invocation on the same source returned
37 entities, 26 imports and 26 persistence variants. The plan PR changes only PMO
roadmap data and fixture/requirements documents, not producer inputs or runtime
code. Guard, upstream, secret-scan, PMO validation and build/minimum checks pass.
These hard-coded host integration expectations need reconciliation with the
current approved import definitions; do not change the producer merely to
satisfy old counts.

Requirements for 6.1.109: independently enumerate the current approved source
metadata/CSV definitions and update these three host tests accordingly. Include
specific expectations for newly represented imports, rather than deriving every
expected result from the producer under test. Retain the independent Students
field/relationship oracle, distinct logical/import/payload/physical layers,
ownership and steward checks, current source citations, freshness validation,
closed binding, no-write assertions and the unchanged real HTTP/client journey.
No generic attached-PMO source change, hash/receipt relaxation, schema write or
product UI change is requested. A broader defect requires its own approved scope.

Verify the three test files, pmo-entity and root groups, full quality, PMO scope and
exact-head finish; preserve initial failures as well as passing evidence. This is
a prerequisite for the housing route/cards work so their PRs retain the required
quality gates. No deployment, configuration or credential is added.


## Implementation verification (2026-12-21)

PR #1509 independently enumerates all 26 approved imports and checks the new
transfer-credit and program-requirement fields, registrar ownership, references,
payload keys and field layers. The original focused run had four stale-count
failures; the repaired files pass all 18 checks. Customer-onboarding passes all
148 tests, including its reviewed metadata/source-hash check.

At head `37bcd6d4c6286bea1dda4ddba284eb7d6ef33d35`, CI root, pmo-entity,
release-tools, PMO, platform-server, UI and domain tests pass, as do build, minimum
Node, scope, upstream and secret checks. Required quality remains failed because
`packages/ui-student/src/status-browser.test.js` fails its private-reference/other-record
assertion twice. Plan PR #1505 already tracks that independent privacy defect;
no assertion is suppressed and the prerequisite has not merged.

The initial local aggregate was stopped after process-sandbox Chrome launches
failed. It also retained a nonwritable default npm-cache error and a launcher
shutdown assertion. A focused run with the writable cache passes extraction
reproducibility but retains the sandbox launcher-shutdown failure. The two
platform Chrome files pass all 19 checks outside the process sandbox using the
dedicated local PostgreSQL fixture. These diagnostics do not turn the initial
aggregate into a pass.
