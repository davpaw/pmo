# Enrollment: deliver the missing Atlas journeys

Plan date: 2026-12-07. Baseline: main `0913c68`, the generated Atlas and current client/server code; no live health is inferred from the snapshot.

Seven Enrollment cells currently have state `gap`. Completed 8.9.7–8.9.13 resolved API access or deliberate exclusion, not the connected result journeys requested here. Keep those decisions complete. Existing registrar Enrollment and enrollment-manager Decisions screens remain in place. Student/applicant demo-only entries and wholly empty role cells are separate from these seven no-screen/no-work cells; this plan does not silently grant them access or claim their delivery.

| Gap cell | Intended outcome | Owning work |
| --- | --- | --- |
| enrollment · advisor | “Show this assigned student's offer” → explicit student/purpose selection → confirmed scoped read and result | 8.9.15, after 8.1.9 |
| enrollment · admissions | Admissions-director may read a permitted offer; admissions-reader is refused despite the shared UI alias | 8.9.15, after 8.1.9 |
| enrollment · aid | Retain authorized aid-summary/eligibility context; offer access is not granted by the design persona | 8.1.10 |
| enrollment · aid-reviewer | Same canonical financial_aid_reviewer boundary; no enrollment offer facts or decision control | 8.1.10 |
| enrollment · admin | Operations context or authorized office handoff; no grant inferred from inherited legacy administrator access | 8.1.10 and existing 7.4.8 |
| enrollment · access-admin | Governed access work or office handoff; no offer entitlement from the role label | 8.1.10 and existing 7.4.8 |
| enrollment · proxy | Retain 8.1.8 beta suite-client exclusion; existing delegated read API is not a delivered portal | 8.1.10; invitation/verified sign-in remains 3.4.8 |

## Chosen interaction and authority

Reuse the advisor and admissions role shells and their shared intent/result area for registered `highered.enrollment.offer`. Build 8.1.9 supplies explicit typed inputs; 8.9.15 supplies the connected role/domain integration. The advisor must select an assigned student and supply a purpose. The office user must hold canonical admissions-director authority. A UI alias, role switch, suggestion or published design persona supplies no authority.

The outcome is a read-only offer result, with source/freshness and a truthful unknown/not-loaded state. It is not offer acceptance, deposit, withdrawal, matriculation or an aid decision. Do not add an enrollment-management screen to display a single contextual result. Existing applicant, registrar and enrollment-manager experiences are reused where a separate authorized task requires their structured workflow.

Results remain local to the authorized session; no student offer or aid facts are appended to model context. Existing subject, caseload, purpose, consent, policy and audit checks remain server-owned. Current lifecycle imports and identity/platform setup own source/configuration and credential rotation. This plan introduces no new service, secret, location or deployment.

## Acceptance sequence

- 8.1.9 first: registered GET inputs and explicit confirmation with identity-safe result handling.
- 8.9.15 next: real served advisor/admissions interactions, server offer results, source/error states and canonical-role refusal tests. The advisor's assigned and unassigned reads must differ by the independent access expectation; admissions-reader must stay denied while admissions-director succeeds only within scope.
- 8.1.10 after domain delivery and 7.4.8: verify all seven cells, including no-grant and revoked-policy administrative cases and consent-bound proxy API boundaries. Do not require 3.4.8 delivery merely to retain the beta client exclusion; do not claim invitation completion here.

G-036 covers dictionary offer/status fields, English/Spanish messages, locale dates/numbers, logical layout and existing preferences. Keyboard/narrow-layout, loading, stale/offline, empty, missing-source and denied tests are required. G-037 requires an observable intent → explicit authorized read → result/refusal journey, without a second shell or automatic service execution.

Atlas screen state changes only for actual registered served routes. Contextual delivery and exclusions must be recorded separately and must not be renamed “live screen” to remove a gap icon. Build 8.1.10 owns the independent matrix and final evidence.

## Contextual read inputs (delivered by 8.1.9)

`highered.enrollment.offer` and `highered.enrollment.matriculation` declare the optional `subject` and `accessReason` in `src/contracts/contextual-read.js`. A person reading their own record sends nothing; a staff reader names the person and a reason, and the server still applies assignment, purpose, consent and policy and audits the cross-person read. Selecting a service is never treated as a completed delivery.

## Offer read in the result area (delivered by 8.9.15)

`highered.enrollment.offer` has a presenter in the shared result area (`packages/ui-kernel/src/read-presenters.js`): the offer status as a shared-ui status pill, the deposit, the response deadline, the onboarding tasks with their status, and whether text reminders were chosen, in English or Spanish with locale dates and currency. It shows no offer identifier, revision, evidence reference or decision control, and makes no request. Advisors and admissions staff use their existing shells and the shared Ask: the person is named with a purpose, an empty purpose or an invalid subject is refused on the page before any request, and the result is cleared when the identity or the role is read again.

The platform keeps the authority. An advisor reaches only assigned students; an unassigned student is refused with no offer data and an access audit entry. An admissions director may read a permitted offer; an admissions reader in the same shell is refused by the published access policy, so the shared presentation alias never elevates authority. Aid, operations, proxy and access-administration cells are unchanged and remain with 8.1.10.

Evidence: kernel host tests, `packages/platform-server/src/enrollment-offer-reads.test.js`, the real-launcher test in `serve-wiring.test.js`, and real-browser tests for the advisor and admissions shells at 320px and 1024px (`offer-browser.test.js` in each package). As for application status, the browser tests answer from a fixture that follows the platform's rules rather than the live platform; the assigned-advisor success is covered by the harness test because the demonstration data assigns no advisor.

## Verification — 8.1.10

The cells in this plan are now recorded in `ATLAS_COVERAGE` (`src/contracts/module-atlas.js`) as `contextual-journey` or `excluded`, with the access matrix in `packages/platform-server/src/journey-access-matrix.test.js` and the real-launcher run in `packages/ui-suite/src/journeys-real.test.js`. See [ATLAS-GAP-COVERAGE-2026-12-04.md](ATLAS-GAP-COVERAGE-2026-12-04.md).
