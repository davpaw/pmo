# Programs: deliver the missing Atlas journeys

Plan date: 2026-12-07. Baseline: main `0913c68`, current Atlas contract and client/server source. Snapshot coverage does not prove service health.

Six Programs cells have state `gap`. Completed 8.21.3–8.21.8 accepted API-only reads or exclusions; they explicitly did not deliver a new Ask/result client. Preserve their historical completion. Existing curriculum-lead, curriculum-committee and dean screens remain unchanged by this plan. Educator, staff and operations/admin demo-only cells, wholly empty cells and the separate unavailable program-review control are not evidence of new entitlement.

| Gap cell | Intended outcome | Owning work |
| --- | --- | --- |
| programs · student | “What does this named program require?” → confirm program → real requirements/counts or unknown result | 8.21.9, after 8.1.9 |
| programs · advisor | Read a named program for advising, without implicitly inspecting another student's record | 8.21.9, after 8.1.9 |
| programs · registrar | Inspect a named program definition in the existing registrar context | 8.21.9, after 8.1.9 |
| programs · catalog-manager | Read the named definition/aggregate revisions without gaining cross-subject student access | 8.21.9, after 8.1.9 |
| programs · access-admin | People/access task or curriculum-office handoff; no new curriculum entitlement from a matrix gap | 8.1.10 and existing 7.4.8 |
| programs · proxy | Retain 8.1.8 beta suite-client exclusion and separately consent-bound delegated read API | 8.1.10; first sign-in remains 3.4.8 |

## Chosen interaction

Use each of the four existing role shells and the shared intent/result flow. The registered `highered.programs.program-details` read uses `GET /v1/programs/program-details?major=...`; it returns the named definition and aggregate revision count, not a student record or an already delivered conversational result. Shared build 8.1.9 owns typed program selection/confirmation and generic dictionary-driven result handling. Under G-012, these role packages must not import ui-programs or one another; ui-programs remains the existing curriculum-role package and a regression consumer. Domain build 8.21.9 owns dictionary-based requirements/count presentation and the four integrations.

Choose a real named program using authorized dictionary/catalog values; do not infer another student's major or manufacture a program when input/source is absent. Display provenance/freshness, unknown fields, unknown program and not-loaded/error states. No new Programs shell, curriculum queue, rules editor or program-record execution is approved. Existing program-review and requirement-change proposals retain their own independent approval and owner-execution boundaries; the honest unavailable review view must not be replaced with fake functionality.

Named definitions are rendered locally. No individual record is loaded or appended to model context. Existing platform/catalog source configuration, identity and credential rotation remain setup-owned; there is no new import, service, key or deployment.

## Acceptance and evidence

After 8.1.9, implement 8.21.9 and run all four journeys against real authenticated APIs. Assert named requirements and aggregate counts, invalid/unknown major behavior, missing data, identity-switch clearing, no operational writes and the catalog-manager's unchanged student-record denial. Native keyboard and narrow-layout operation, English/Spanish labels, dictionary values, locale dates/counts and saved language/theme/text-size/motion/direction cover G-036. The explicit intent → selection/confirmation → result flow covers G-037; a dedicated new route is not justified by an empty cell alone.

Final 8.1.10 joins these four positive journeys with the two exclusions, administrative no-grant/revocation coverage under 7.4.8 and existing proxy authorization/withdrawal boundaries. It updates the evidence ledger and Atlas generation without treating an API, completed decision or generic chat as a new dedicated screen. Actual registered routes and contextual delivery remain separately identifiable.

## Contextual read inputs (delivered by 8.1.9)

`highered.programs.program-details` takes a bounded `major` name and `highered.programs.curriculum-map` a bounded `revisionId`, each with the optional staff `subject` and `accessReason`, declared in `src/contracts/contextual-read.js`. An unknown name still answers `found: false` from the unit; the declaration only bounds what may be asked. Responses stay local to the page and are never added to model context.

## Named program in the result area (delivered by 8.21.9)

`highered.programs.program-details` has a presenter in the shared result area (`packages/ui-kernel/src/read-presenters.js`): the program name, its required course codes, the number of required courses, the number of elective options and the number of open curriculum revisions, in English or Spanish with locale numbers. It shows counts only, never a person, offers no control and makes no request. The student, advisor, registrar and catalog-manager shells reuse the shared Ask and result area; the person names the program and confirms before anything is read, an unsafe name is refused on the page, naming another person without a reason is refused on the page, and an unknown program is answered honestly as not found with no result made up. A refused role sees no program, and the result is cleared when the identity is read again.

The server keeps the authority: all four roles get the same program definition and nothing about a person, even when a registrar names one with a stated reason; the other roles are refused before anything is returned. This read has no proposal, review or program-record effect, and a catalog manager cannot use it to inspect a student.

Evidence: kernel host tests, the real-launcher test in `packages/platform-server/src/serve-wiring.test.js`, and real-browser tests for the four shells at 320px and 1024px (`program-browser.test.js` in ui-student, ui-advisor, ui-registrar and ui-catalog). As for the admissions and enrollment journeys, the browser tests answer from a fixture that follows the platform's rules rather than the live platform. Computer Science is not in the demonstration dataset; the real named program used is Theatre Arts, BA.

## Verification — 8.1.10

The cells in this plan are now recorded in `ATLAS_COVERAGE` (`src/contracts/module-atlas.js`) as `contextual-journey` or `excluded`, with the access matrix in `packages/platform-server/src/journey-access-matrix.test.js` and the real-launcher run in `packages/ui-suite/src/journeys-real.test.js`. See [ATLAS-GAP-COVERAGE-2026-12-04.md](ATLAS-GAP-COVERAGE-2026-12-04.md).
