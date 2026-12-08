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
