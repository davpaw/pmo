# Admissions: deliver the missing Atlas journeys

Plan date: 2026-12-07. Baseline: main `0913c68`, the checked-in module Atlas contract and its actual suite routes. This inspection establishes planned delivery, not live service health.

The matrix has five Admissions cells with state `gap` (no screen and no open work). Completed 8.9.2–8.9.6 recorded API-only or exclusion decisions; those decisions did not create the connected client now requested. Keep their completion history. Existing applicant My application/Notices and the admissions office Applications queue already have screens and are not gaps in this plan. The prospect's demo-only entry and wholly empty/unmodeled role cells do not establish entitlement.

| Gap cell | Intended outcome | Owning work |
| --- | --- | --- |
| admissions · student | “What is the status of my application?” → explicit own-record read → real status, not loaded or refusal | 8.9.14, after 8.1.9 |
| admissions · registrar | Select an authorized subject and record a purpose → explicit status read → scoped result and audit | 8.9.14, after 8.1.9 |
| admissions · admin | Operations identity gets no admissions grant from the matrix; use authorized operational context or an admissions-office handoff | 8.1.10; policy enforcement remains 7.4.8 |
| admissions · access-admin | Access administration is not an application-review entitlement; governed People/access work or office handoff | 8.1.10; policy enforcement remains 7.4.8 |
| admissions · proxy | Retain the 8.1.8 beta suite-client exclusion; delegated read API remains separately subject/purpose/consent/expiry-bound | 8.1.10; invitation/first sign-in remains 3.4.8 |

## Chosen interaction

Use the current student/registrar shell's shared intent/result area. The existing kernel can suggest a service and explicitly submit a GET, but offers no reusable typed subject/purpose collection for these journeys. Shared build 8.1.9 extends that flow rather than adding an admissions shell or exposing the office queue. The relevant registered work unit is `highered.admissions.application-status`. Application status is not the protected application file and is not authority to admit, reject or waitlist an applicant.

Build 8.9.14 owns student and registrar integration, shared lifecycle presentation and scoped API/browser tests. Inputs come from the registry and data dictionary. Self-service identity is bound at the server; staff choose a permitted subject and purpose explicitly. Status data is rendered locally and is not sent back to a model. Existing guidance consent, restricted-context minimization, record authorization, policy and audit continue to apply. No new provider, credential, import or deployment is required; current setup owns platform/identity/source configuration and rotation.

## Delivery and acceptance

1. Merge this plan before starting 8.1.9. Its versioned declarative read-input contract preserves current zero-parameter reads and governed proposals, rejects arbitrary paths/read-to-write substitution and clears pending state when identity changes.
2. Implement 8.9.14 after 8.1.9. Real authenticated browser/API evidence must show student A's status, denial of B's record, the registrar's subject/purpose read, no-purpose denial and a truthful not-loaded source. No local fixture may supply fallback application data.
3. Complete the independent cross-domain verification in 8.1.10 after the domain builds and 7.4.8. Test missing/revoked policy and mixed identities without broadening runtime grants to make UI assertions pass. Valid institutional grants remain policy-defined, not an immutable job/workspace ban.

G-036 acceptance includes dictionary status values, English/Spanish messages, locale dates/numbers, logical layout and saved language/theme/text-size/motion/direction. Native controls support keyboard and narrow layouts. Loading, unknown, empty, stale, offline and denied states must remain distinct. G-037 acceptance is the verified intent-to-result journey above; a new navigation destination needs a separately justified structured task.

Atlas delivery must stay honest: a server API or completed decision is not a shipped client. Actual registered served screens alone change screen state. A contextual result or deliberate exclusion needs distinct linked delivery evidence, not a fabricated route or a new role entitlement. Final evidence and generation are owned by 8.1.10.

## Contextual read inputs (delivered by 8.1.9)

The shared intent flow now collects the typed inputs a registered read declares in `src/contracts/contextual-read.js`: for `highered.admissions.application-status`, `highered.admissions.requirements` and the admissions reads that take them, the optional `subject` and `accessReason` (staff only; a self-service reader leaves them empty and the server binds the caller) and, for requirements, a bounded `major`. The page and the server both validate; a refused field is named, never echoed; no proposal or write happens through a read.

## Application status in the result area (delivered by 8.9.14)

`highered.admissions.application-status` now has a presenter in the shared result area (`packages/ui-kernel/src/read-presenters.js`): the stage as a shared-ui status pill, the term, the intended program, the submission date and the number of documents received, in English or Spanish with locale dates. It shows no evidence reference, no identifier and no decision control, and it makes no request. A student reads only their own record; another student's is refused by the server and nothing of it reaches the page. A registrar names a person and a purpose; a missing purpose or an invalid subject is refused on the page before any request. The result is cleared when the identity is read again.

Evidence: kernel host tests, the real-launcher API test in `packages/platform-server/src/serve-wiring.test.js`, and real-browser tests for the student and registrar shells at 320px and 1024px (`status-browser.test.js` in each package). The browser tests answer from a fixture server that follows the platform's rules, so they do not yet prove a browser talking to the live platform; the launcher test proves the platform's answers separately. The registrar read returns the office's full application view from the server; the page shows only the status fields, and trimming the response for staff outside the admissions office belongs to the admissions package, which this step did not change.

## Verification — 8.1.10

The cells in this plan are now recorded in `ATLAS_COVERAGE` (`src/contracts/module-atlas.js`) as `contextual-journey` or `excluded`, with the access matrix in `packages/platform-server/src/journey-access-matrix.test.js` and the real-launcher run in `packages/ui-suite/src/journeys-real.test.js`. See [ATLAS-GAP-COVERAGE-2026-12-04.md](ATLAS-GAP-COVERAGE-2026-12-04.md).
