# Atlas gap coverage — December 4, 2026

Planning evidence for 5.2.29. Baseline: origin/main at 19efbf7, inspected with buildAtlas() from scripts/build-module-atlas.mjs before adding this backlog. No product source or permissions changed.

The current registry has 172 applicable cells: 21 live-api, 21 pilot-fixture, 34 demo-only, 87 no-screen-open-work, 9 gap. All 96 cells without suite screens now have individual decision steps, including the nine literal gap cells. The 87 cells with open module work also need explicit role outcomes; module-level open work is not proof that a role's screen is planned. Historical findings in MODULE-ATLAS-DESIGN.md used an earlier snapshot.

## AI-first design rule

G-037 records AI-first as the primary design rule for all 107 gap decisions. Begin with the user intent and assess an authorized conversation, contextual answer, actionable recommendation/proposal or existing shared view. A dedicated screen, role shell or top-level navigation destination requires a concrete task, accessibility, structured-input or visual-comparison reason. Missing Atlas screen coverage alone does not establish a need for more screens. Each step records the chosen interaction, the reason, existing authorized tool/data paths and the approval/policy/audit boundaries. Missing AI capabilities become explicit implementation steps. This follows [AI-Native Alignment Plan, Phase 6](../AI-NATIVE-ALIGNMENT-PLAN.md#phase-6--intent-first-experience): intent and the approval/exception inbox lead; module screens are justified drill-downs. Each decision requires a verifiable intent-to-outcome journey and G-036 coverage of dictionary, locale, translation and saved preferences. A valid outcome may intentionally leave the Atlas screen cell unchanged; do not relabel conversational delivery as a suite screen.

## Outcome rules

The individual decision steps remain roadmap owners. The aggregate beta outcomes recorded below do not mark those steps complete or authorize their future refinements. A missing screen is a finding to resolve, not approval to extend access. Each cell step must name an AI-first journey and implementation step, justify a dedicated screen when needed, reuse an existing shared view or reachable route, justify demo-only/excluded access, or correct overly broad scope. Role vocabulary stays with 5.2.28; inherited operator permissions stay with 7.4.7. Individual cell decisions depend on the relevant missing-role decision. The aggregate reconciliation remains 5.2.29. Decisions may be documented without changing runtime code; accepted builds need their own approved scope, tests and onboarding coverage.

## Missing suite roles

| Role | Step | Related existing work | Recorded beta outcome |
| --- | --- | --- | --- |
| prospect | 8.1.3 | 5.2.28 | Demo-only public guest journey; no authenticated student shell or person data. Role vocabulary stays source-qualified. |
| educator | 8.1.4 | 5.2.28 | Demo-only educator journey; no advisor or general-staff permission implied. No new suite shell. |
| health-staff | 8.1.5 | 4.6.1, 8.17.2 | API-only assigned-student appointment/immunization work; no clinical records and no new suite shell. |
| staff | 8.1.6 | 5.2.28 | Existing general-staff demo plus authorized catalog/campus-life/own-support/operations API reads; no specialist office alias or new shell. |
| compliance-officer | 8.1.7 | 8.19.2 | Exclude authenticated operational UI until a scoped platform authority exists; never alias auditor or institution-admin. |
| proxy | 8.1.8 | 3.4.7, 3.4.8, 3.5.7 | Exclude a new suite shell in beta; retain explicit-consent, read-only delegated API access and deny proposals/health/support/safety. 3.4.8 and 3.5.7 remain safeguards owners. |

## Every cell without a suite screen

Baseline state is retained so a deliberate interaction decision cannot be mistaken for shipping a suite screen. Every row now records its aggregate beta outcome; the individual decision step remains the owner for later refinement. No new runtime entitlement or dedicated screen is accepted by this reconciliation.

| Module | Role | Baseline state | Individual owner | Recorded beta outcome |
| --- | --- | --- | --- | --- |
| admissions | student | no-screen-open-work | 8.9.2 | Decision verified: API-only own-record contextual read through highered.admissions.application-status; no new student admissions screen. Existing permission boundary retained; no new build accepted. The student SELF_SERVICE grant in auth.js includes admissions read/propose. Broad propose scope is not an admissions-decision entitlement. The existing student experience is rendered by ui-student with ui-kernel; ui-admissions applications is an office queue bound to admissions-reader/director, not a student destination. Verify: Authenticate student A, explicitly read application-status without selecting another subject, and receive only A’s status or a truthful not-loaded response. A request for student B must be denied; it must not expose B’s record in the result or AI context. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| admissions | registrar | no-screen-open-work | 8.9.3 | Decision verified: API-only office-scoped contextual read through highered.admissions.application-status; no registrar admissions queue or new screen. Existing permission boundary retained; no new build accepted. The registrar workspace grant in auth.js includes admissions read/propose and cross-subject office access. api.js still requires the explicit subject and access reason with audit evidence; this is not an admissions-reader/director identity. ui-registrar and ui-kernel remain the registrar rendering packages; ui-admissions applications is reserved to its bound office roles. Verify: An authenticated registrar supplies a valid subject and access reason for an application-status read; the permitted office request returns status or not-loaded with audit evidence. Missing purpose, invalid subject or a caller without admissions scope must be refused; no admissions decision is executed. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| admissions | admin | no-screen-open-work | 8.9.4 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| admissions | access-admin | no-screen-open-work | 8.9.5 | Decision verified: Exclude a new admissions screen or entitlement for the access-admin job. Retain its existing Operations/People context; access remains subject to explicit institutional policy. Existing permission boundary retained; no new build accepted. The merged 7.4.7 decision separates access-admin identity from institution-admin privilege. Current auth.js still supplies broad institution-admin scopes and existing access-scope.js restrictions; this decision does not claim that runtime reach has narrowed. ui-services/ui-kernel own the existing access-administration fixture inbox and reviews; the registry names highered.people.role-request/access-review proposals and people.review-schedule reads, but this decision does not claim the fixture is wired to a live People client; ui-admissions applications remains the admissions-reader/director queue. Institutional policy can assign a permitted task after role creation; it is not an immutable workspace allowlist inferred from a role label. Build 7.4.8 owns policy enforcement and mixed-role, missing/revoked policy, consent, approval and audit proof, with independent matrix 7.4.3. No additional domain UI or privilege expansion is accepted here. Verify: A access-admin user asks for admissions information. The existing service returns only what its current workspace, subject, purpose and policy checks permit, or refuses/refers to the domain owner. The future 7.4.8 matrix must show an ungranted admissions task denied, a published scoped grant allowed and revocation denied again without changing role identity. Current broad legacy scope is recorded as a migration boundary, not falsely asserted absent; a fixture switch or Atlas cell supplies no permission. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| admissions | proxy | no-screen-open-work | 8.9.6 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| recruiting | access-admin | no-screen-open-work | 8.22.2 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| enrollment | advisor | no-screen-open-work | 8.9.7 | Decision verified: API-only assigned-caseload contextual read through highered.enrollment.offer; no advisor enrollment screen. Existing permission boundary retained; no new build accepted. The advisor grant in auth.js includes enrollment read/propose; access-scope.js classifies advisor as assignment-bound. The server resolves subject, requires cross-subject purpose and audits access. ui-advisor with ui-kernel remains the rendering boundary, not a new ui-admissions destination. Verify: An authenticated advisor reads an assigned student’s offer with an access reason and receives the permitted offer or not-loaded result. The same advisor requesting an unassigned student must receive CROSS_SUBJECT_DENIED with NOT_ASSIGNED recorded in access.denied audit evidence and no offer data, even if a routing suggestion named the unit. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| enrollment | admissions | no-screen-open-work | 8.9.8 | Decision verified: API-only highered.enrollment.offer for admissions-director; admissions-reader explicitly excluded. No automatic elevation or enrollment screen. Existing permission boundary retained; no new build accepted. ui-admissions is bound to both admissions-reader and admissions-director, but auth.js grants enrollment only to admissions-director. The shared fixture role admissions is a presentation alias, not authority. ui-admissions/ui-kernel renders the existing office queue; enrollment offer remains an authorized domain API read, not a new queue tab. Verify: An authenticated admissions-director supplies the permitted subject and purpose for enrollment.offer and receives the offer or not-loaded response with audit evidence. Repeat as admissions-reader: enrollment is refused despite access to admissions.queue; a role switch or fixture must not add scope. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| enrollment | aid | no-screen-open-work | 8.9.9 | Decision verified: Exclude enrollment records and a new enrollment screen for aid. Retain authorized student-aid.aid-summary / aid-eligibility.eligibility context only. Existing permission boundary retained; no new build accepted. The live aid experience maps to canonical financial_aid_reviewer. auth.js grants student-aid, aid-eligibility and finances, with no enrollment grant in either normal or read-only workspace access. Protected aid reads retain office/purpose/policy/audit controls. ui-aid/ui-kernel render existing aid work; ui-money’s fixture platform integration remains separately owned by 5.2.21 and grants no enrollment entitlement. Verify: An authenticated financial_aid_reviewer can use an already authorized aid-summary or eligibility read with the required subject and purpose. enrollment.offer must be denied and no enrollment facts sent to an AI. A handoff directs the authorized enrollment office to act; it never accepts an offer or changes a deposit. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| enrollment | aid-reviewer | no-screen-open-work | 8.9.10 | Decision verified: Exclude enrollment records and a new enrollment screen for aid-reviewer. Existing authorized aid context suffices. Existing permission boundary retained; no new build accepted. The ui-money aid-reviewer fixture alias maps to canonical financial_aid_reviewer, the same permission identity as live aid. auth.js grants no enrollment access, including read-only grants. ui-money remains a labelled fixture pending 5.2.21; the live ui-aid/ui-kernel surfaces do not promote that alias to enrollment authority. Verify: A reviewer may read permitted aid-summary/eligibility with server office/purpose checks. enrollment.offer must be refused for financial_aid_reviewer; selecting aid-reviewer in a fixture cannot grant it. No offer, deposit or enrollment decision appears in the reviewer’s result or private AI context. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| enrollment | admin | no-screen-open-work | 8.9.11 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| enrollment | access-admin | no-screen-open-work | 8.9.12 | Decision verified: Exclude a new enrollment screen or entitlement for the access-admin job. Retain its existing Operations/People context; access remains subject to explicit institutional policy. Existing permission boundary retained; no new build accepted. The merged 7.4.7 decision separates access-admin identity from institution-admin privilege. Current auth.js still supplies broad institution-admin scopes and existing access-scope.js restrictions; this decision does not claim that runtime reach has narrowed. ui-services/ui-kernel own the existing access-administration fixture inbox and reviews; the registry names highered.people.role-request/access-review proposals and people.review-schedule reads, but this decision does not claim the fixture is wired to a live People client; ui-admissions applications remains the admissions-reader/director queue. Institutional policy can assign a permitted task after role creation; it is not an immutable workspace allowlist inferred from a role label. Build 7.4.8 owns policy enforcement and mixed-role, missing/revoked policy, consent, approval and audit proof, with independent matrix 7.4.3. No additional domain UI or privilege expansion is accepted here. Verify: A access-admin user asks for enrollment information. The existing service returns only what its current workspace, subject, purpose and policy checks permit, or refuses/refers to the domain owner. The future 7.4.8 matrix must show an ungranted enrollment task denied, a published scoped grant allowed and revocation denied again without changing role identity. Current broad legacy scope is recorded as a migration boundary, not falsely asserted absent; a fixture switch or Atlas cell supplies no permission. Individual PMO completion notes record tool, approval/audit and G-036/G-037 evidence. |
| enrollment | proxy | no-screen-open-work | 8.9.13 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| programs | student | no-screen-open-work | 8.21.3 | Existing contextual read: highered.programs.program-details. Own record only (public catalog/program/directory reads contain no peer records). No dedicated screen; shared Ask/read result suffices. |
| programs | advisor | no-screen-open-work | 8.21.4 | Existing contextual read: highered.programs.program-details. Assigned caseload where a subject is involved; no unassigned-student access. No dedicated screen; shared Ask/read result suffices. |
| programs | registrar | no-screen-open-work | 8.21.5 | Existing contextual read: highered.programs.program-details. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| programs | catalog-manager | no-screen-open-work | 8.21.6 | Existing contextual read: highered.programs.program-details. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| programs | access-admin | no-screen-open-work | 8.21.7 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| programs | proxy | no-screen-open-work | 8.21.8 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| registration | advisor | no-screen-open-work | 8.23.3 | Existing contextual read: highered.registration.schedule. Assigned caseload where a subject is involved; no unassigned-student access. No dedicated screen; shared Ask/read result suffices. |
| registration | scheduler | no-screen-open-work | 8.23.4 | Existing contextual read: highered.registration.schedule. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| registration | admin | no-screen-open-work | 8.23.5 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| registration | access-admin | no-screen-open-work | 8.23.6 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| registration | proxy | no-screen-open-work | 8.23.7 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| academics | registrar | no-screen-open-work | 8.10.2 | Existing contextual read: highered.academics.degree-progress. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| academics | dean | no-screen-open-work | 8.10.3 | Existing contextual read: highered.academics.degree-progress. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| academics | admin | no-screen-open-work | 8.10.4 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| academics | access-admin | no-screen-open-work | 8.10.5 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| academics | proxy | no-screen-open-work | 8.10.6 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| catalog | student | no-screen-open-work | 8.15.2 | Existing contextual read: highered.catalog.course-search. Own record only (public catalog/program/directory reads contain no peer records). No dedicated screen; shared Ask/read result suffices. |
| catalog | advisor | no-screen-open-work | 8.15.3 | Existing contextual read: highered.catalog.course-search. Assigned caseload where a subject is involved; no unassigned-student access. No dedicated screen; shared Ask/read result suffices. |
| catalog | curriculum-lead | no-screen-open-work | 8.15.4 | Existing contextual read: highered.catalog.course-search. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| catalog | curriculum-committee | no-screen-open-work | 8.15.5 | Existing contextual read: highered.catalog.course-search. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| catalog | scheduler | no-screen-open-work | 8.15.6 | Existing contextual read: highered.catalog.course-search. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| catalog | staff | no-screen-open-work | 8.15.7 | API-only public catalog.course-search; no person records or publication authority. Existing demo/shared catalog view suffices; no new staff shell. |
| catalog | admin | no-screen-open-work | 8.15.8 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| catalog | access-admin | no-screen-open-work | 8.15.9 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| catalog | proxy | no-screen-open-work | 8.15.10 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| schedule-optimizer | student | no-screen-open-work | 8.25.2 | Deliberate optimizer-screen exclusion: scenario/simulation are staff work, despite broad workspace scopes. Use existing registration.schedule read for own/assigned schedule; no optimization or scenario access inferred. |
| schedule-optimizer | advisor | no-screen-open-work | 8.25.3 | Deliberate optimizer-screen exclusion: scenario/simulation are staff work, despite broad workspace scopes. Use existing registration.schedule read for own/assigned schedule; no optimization or scenario access inferred. |
| schedule-optimizer | admin | no-screen-open-work | 8.25.4 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| schedule-optimizer | access-admin | no-screen-open-work | 8.25.5 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| schedule-optimizer | proxy | no-screen-open-work | 8.25.6 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| records | advisor | no-screen-open-work | 8.23.8 | Existing contextual read: highered.records.transcript. Assigned caseload where a subject is involved; no unassigned-student access. No dedicated screen; shared Ask/read result suffices. |
| records | admin | no-screen-open-work | 8.23.9 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| records | access-admin | no-screen-open-work | 8.23.10 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| records | proxy | no-screen-open-work | 8.23.11 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| finances | aid | no-screen-open-work | 8.18.2 | Existing contextual read: highered.finances.account-balance. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| finances | aid-reviewer | no-screen-open-work | 8.18.3 | Existing contextual read: highered.finances.account-balance. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| finances | admin | no-screen-open-work | 8.18.4 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| finances | access-admin | no-screen-open-work | 8.18.5 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| finances | proxy | no-screen-open-work | 8.18.6 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| student-aid | student | no-screen-open-work | 8.11.3 | Existing contextual read: highered.student-aid.aid-summary. Own record only (public catalog/program/directory reads contain no peer records). No dedicated screen; shared Ask/read result suffices. |
| student-aid | student-accounts | no-screen-open-work | 8.11.4 | Deliberate aid-record exclusion: accounts has finances scope, not protected aid access. Use existing finances.reconciliation in the accounts workspace; no new entitlement. |
| student-aid | admin | no-screen-open-work | 8.11.5 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| student-aid | access-admin | no-screen-open-work | 8.11.6 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| student-aid | proxy | no-screen-open-work | 8.11.7 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| aid-eligibility | student | no-screen-open-work | 8.18.7 | Existing contextual read: highered.aid-eligibility.eligibility. Own record only (public catalog/program/directory reads contain no peer records). No dedicated screen; shared Ask/read result suffices. |
| aid-eligibility | aid | no-screen-open-work | 8.18.8 | Existing contextual read: highered.aid-eligibility.eligibility. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| aid-eligibility | admin | no-screen-open-work | 8.18.9 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| aid-eligibility | access-admin | no-screen-open-work | 8.18.10 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| aid-eligibility | proxy | no-screen-open-work | 8.18.11 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| support | advisor | no-screen-open-work | 8.26.2 | Existing contextual read: highered.support.case-status. Assigned caseload where a subject is involved; no unassigned-student access. No dedicated screen; shared Ask/read result suffices. |
| support | staff | no-screen-open-work | 8.26.3 | API-only support.case-status for the caller’s own case; general staff cannot inspect student counselling or act as a coach. No new suite shell. |
| support | admin | no-screen-open-work | 8.26.4 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| support | access-admin | no-screen-open-work | 8.26.5 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| student-health | health-staff | no-screen-open-work | 8.17.3 | API-only authorized health-staff appointment/immunization reads for assigned students; no new suite shell or clinical-record view. The missing-role decision retains suite ownership; 8.17.2 fixes the existing standalone Purpose option. |
| student-id | admin | no-screen-open-work | 8.26.6 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| student-id | access-admin | no-screen-open-work | 8.26.7 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| student-id | proxy | no-screen-open-work | 8.26.8 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| people | student | no-screen-open-work | 8.26.9 | Existing contextual read: highered.people.directory. Own record only (public catalog/program/directory reads contain no peer records). No dedicated screen; shared Ask/read result suffices. |
| dorms | admin | gap | 8.14.2 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| dorms | access-admin | gap | 8.14.3 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| dorms | proxy | gap | 8.14.4 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| food-plans | admin | no-screen-open-work | 8.14.5 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| food-plans | access-admin | no-screen-open-work | 8.14.6 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| food-plans | proxy | no-screen-open-work | 8.14.7 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| parking | student-affairs | gap | 8.14.8 | Existing contextual parking.availability for non-person availability; no cross-student permit/citation read inferred. Domain owner handles protected follow-up. |
| parking | admin | gap | 8.14.9 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| parking | access-admin | gap | 8.14.10 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| parking | proxy | gap | 8.14.11 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| safety | student | gap | 8.14.12 | Existing contextual read: highered.safety.emergency-guidance. Own record only (public catalog/program/directory reads contain no peer records). No dedicated screen; shared Ask/read result suffices. |
| safety | access-admin | gap | 8.14.13 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| campus-life | student | no-screen-open-work | 8.14.14 | Existing contextual read: highered.campus-life.event-search. Own record only (public catalog/program/directory reads contain no peer records). No dedicated screen; shared Ask/read result suffices. |
| campus-life | staff | no-screen-open-work | 8.14.15 | API-only campus-life.event-search for permitted published events. No student-specific RSVP, membership or moderation authority and no new suite shell. |
| campus-life | admin | no-screen-open-work | 8.14.16 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| campus-life | access-admin | no-screen-open-work | 8.14.17 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| campus-life | proxy | no-screen-open-work | 8.14.18 | Deliberate suite-UI exclusion for beta. Existing consent-bound read API only; no student alias, proposal, private AI context or new shell. Invitation/first-sign-in remains 3.4.8; delivered 3.5.7 owns consent-bound authorization. |
| reports | registrar | no-screen-open-work | 8.24.2 | Existing contextual read: highered.reports.metric. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| reports | dean | no-screen-open-work | 8.24.3 | Existing contextual read: highered.reports.metric. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| reports | admissions | no-screen-open-work | 8.24.4 | Existing contextual reports.metric read for admissions-director only; admissions-reader gains no report scope. Read-only report access, no export/build/subscription. |
| reports | enrollment-manager | no-screen-open-work | 8.24.5 | Existing contextual read: highered.reports.metric. Existing office/workspace scope only; no new permission. No dedicated screen; shared Ask/read result suffices. |
| reports | access-admin | no-screen-open-work | 8.24.6 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| operations | access-admin | no-screen-open-work | 8.19.3 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| compliance | access-admin | no-screen-open-work | 8.19.4 | Scope correction: exclude a new domain screen or domain entitlement for this job. Existing broad institution-admin inheritance is not evidence of need; 7.4.7 owns least privilege. |
| compliance | compliance-officer | no-screen-open-work | 8.19.5 | Scope correction: compliance-officer has no platform entitlement; auditor is not its alias. Exclude operational access until the separately scoped role/authority decision in 8.19.5. |

## Demo navigation findings

| Module | Step | Aggregate outcome |
| --- | --- | --- |
| catalog | 8.4.3 | Retain existing catalog-manager/releases and registrar/publication-gate suite drill-downs; public course answers need no new top-level demo route. |
| schedule-optimizer | 8.4.4 | Retain scheduler/scenario and registrar/scenario-gate drill-downs for staff visual comparison; no student optimization destination. |
| student-aid | 8.4.5 | Retain aid/aid and aid-reviewer/aid-disbursement drill-downs; own aid-summary answers lead. |
| aid-eligibility | 8.4.6 | Retain aid-reviewer/eligibility and aid-director/impact-gate drill-downs; own eligibility answer leads. |
| campus-life | 8.4.7 | Retain student-affairs/announcements and events-moderator/events drill-downs; published event/club answers lead. |

## Existing work and Atlas publication

The 21 pilot-fixture cells already have named platform API steps (below). They retain those owners. The 34 demo-only cells already have a reachable demo surface; 5.2.29 reconciles whether any require further suite delivery after the role and cell decisions. This pass does not invent additional feature requirements from demo coverage. Existing workstream 8 accessibility/rendering findings retain their existing steps.

| Module | Role | API step |
| --- | --- | --- |
| admissions | applicant | 5.2.12 |
| recruiting | recruiter | 5.2.17 |
| recruiting | enrollment-manager | 5.2.17 |
| recruiting | talent-lead | 5.2.17 |
| enrollment | enrollment-manager | 5.2.17 |
| programs | curriculum-lead | 5.2.18 |
| programs | curriculum-committee | 5.2.18 |
| programs | dean | 5.2.18 |
| schedule-optimizer | scheduler | 5.2.20 |
| finances | student-accounts | 5.2.21 |
| student-aid | aid-reviewer | 5.2.21 |
| student-aid | aid-director | 5.2.21 |
| aid-eligibility | aid-reviewer | 5.2.21 |
| aid-eligibility | aid-director | 5.2.21 |
| support | support-coach | 5.2.15 |
| student-id | id-office | 5.2.15 |
| people | department-admin | 5.2.15 |
| people | access-admin | 5.2.15 |
| reports | executive | 5.2.11 |
| reports | institutional-research | 5.2.22 |
| reports | data-steward | 5.2.22 |

Step 8.4.8 refreshes the generated Atlas after this plan merges. Plan branches permit PMO data and docs only, so the generated contract is intentionally unchanged in this PR.

## Assumptions and verification

- “Every gap” includes all current no-screen cells, not just the nine marked !, plus absent suite roles and missing top-level demo navigation.
- Existing vocabulary, least-privilege, API and UI-review steps remain owners; no completed work is reopened.
- The user confirmed AI-first as the primary rule for necessity and interaction design; dedicated screens require justification.
- Individual decisions do not authorize new permissions, configuration or deployments.
- Planning inventory recorded on 2026-12-04: 108 roadmap steps added through pmo plan add and the existing roadmap reconciliation updated through pmo plan set. Evidence: this ledger and packages/pmo/data/plan.json. Required checks: npm run pmo:validate, npm run pmo -- check, and explicit one-to-one comparison of the baseline missing cells with this ledger and new plan entries.

## Initial merge blocker — December 4, 2026

PR #523 was checked for merge at the owner's request. The PMO minimum CI job failed both repository snapshot-size tests: the clean-CI snapshot is 132,461 characters against a 120,000-character limit. Guard, secret scan and upstream checks passed. All 108 roadmap steps remain intact. Step 6.1.64 now records both growing-plan and PR-cache coverage. Its generic source correction must be approved and delivered through davpaw/pmo and integrated in HigherEd before #523 can meet the quality gate; source changes cannot be made on this plan branch. A prerequisite plan PR for that scope can land independently of the blocked Atlas backlog. PR #523 remains open, unmerged. Failure evidence: https://github.com/davpaw/HigherEd/actions/runs/47334656712/job/145046850756 .

## Snapshot blocker resolved — December 4, 2026

Generic snapshot-budget source merged in davpaw/pmo PR #45 (83dc28986ce4c038d4102c10e4400507b8960ddc). The separately approved host prerequisite is PR #524; step 6.1.64 was implemented and merged through HigherEd PR #525 (173c862), whose guard, full quality, secret scan and upstream checks passed. The shared helper and synthetic regressions carry content-bound receipts. All 108 Atlas steps and the AI-first G-037 rule are retained. This branch now includes the integration from main and reruns its own exact-head checks before merge. No snapshot test limit was raised. The generated Atlas refresh remains roadmap step 8.4.8.

## Aggregate reconciliation — step 5.2.29

This is the beta interaction decision for the exact current inventory: 96 no-screen cells, six absent suite roles and five demo-navigation findings. It accepts contextual reads or deliberate exclusions; it accepts no new screen, permission, navigation registry change or AI executor. The five navigation findings are explicitly assigned to 8.4.3–8.4.7, with publication by 8.4.8. Their final deep-link decisions follow in those steps. Existing 34 demo-only cells retain demo-only status: fixture visibility is not an authorization grant or production delivery claim. The 21 pilot-fixture cells retain their named API owners above, without treating unrelated module work as coverage for another role.

### Shared contextual interaction and its limits

For an already mounted pilot role, “Ask your college” uses ui-kernel api-host.ask and POST /v1/platform/ai/route to propose a selected registry work unit. The person explicitly chooses Read record; the GET /v1/<namespace>/<unit> route performs the read. The routing response is not permission and cannot execute a mutation. Non-pilot roles described as API-only have existing domain HTTP paths, not a claim that a suite conversational shell has shipped. A task requiring new routing vocabulary, capability or display remains excluded here; its individual decision owner must name a separately scoped build before accepting it.

The named reads are selected from src/contracts/gw-mcp-work-units.js. They pass the existing platform authentication, workspace scopes and policy/consent gate in api.js; person reads also enforce access-scope.js office/caseload restrictions, with cross-subject purpose and audit evidence. No record rows go to a model merely because a design lists an “ask.” Read handlers can answer not loaded; those answers never become a positive record/eligibility claim. The authorization-matrix expectations and tests independently exercise refusal, own record, permitted reach and proxy cases. The ledger's role aliases follow 5.2.28; the fixture admissions role does not erase reader/director separation.

Changes are governed proposals in the owning domain, with its policy, consent, independent approver and execution/audit boundary. The shared approval inbox is appropriate for review/decision tasks already wired to it; unsupported domain inbox actions stay API-only under existing step 5.2.2. No new action or inbox integration is accepted by this decision. Public catalog/program comparisons, an assigned student's progress and a person's own aid status can finish as contextual answers. A dedicated screen is justified only later for structured authoring, accessible complex input or visual comparison beyond an answer; absent Atlas cells do not supply that justification.

### Proxy and administrative boundaries

Every proxy row is an explicit beta suite-UI exclusion, not a denial of existing delegated API reads. Consent must bind subject, scope, expiry and revocation; health, support and safety stay unavailable, proposals stay forbidden. Step 3.5.7 is complete and supplies existing proxy authorization/consent checks; 3.4.8 remains roadmap for email invitations and first-sign-in linking. Invitation onboarding is not assumed shipped by this document. Every admin/access-admin row excludes expanding domain UI on inherited institution-admin scopes; 7.4.7 remains the required least-privilege correction. Existing operational/access-management screens are retained for their actual jobs, without changing runtime mappings here.

### Verifiable journeys and G-036

A student asks for course information, explicitly reads catalog.course-search and receives public course facts without a navigation change or any person data. An assigned advisor asks for degree progress and receives only the assigned student's facts; an unassigned request is refused and audited. An accounts officer asking for protected aid receives no aid-record entitlement and continues through finances.reconciliation instead. A proxy with expired/revoked consent is refused even when a matching Atlas row exists. An institution administrator does not obtain a health/counselling/safety subject view through this ledger. Verify those boundaries with existing academic, authorization-matrix, consent, access-scope and kernel API-host tests.

This decision writes no user-facing labels or values. Named fields and allowed values remain dictionary/vocabulary authority. Existing shared views retain their current formatting and accessibility limitations; this document does not claim a localization retrofit. Locale-aware formats, whole-message catalogs and saved language/theme/text-size/motion application are explicitly delivered by 8.38.2, 8.37.2 and 8.2.2; other surfaces retain their own UI steps. New journeys must exercise longer translations, right-to-left layout and saved preferences in the scoped build that accepts them. No untranslated new screen is being introduced here.

### Navigation decision: catalog (8.4.3)

Aggregate outcome: retain the existing suite drill-down `#/catalog-manager/releases` and the contextual read journey named above.

No new top-level demo destination or registry change is accepted by the aggregate decision. A fixture role switch is a presentation aid, never an authentication or permission grant.

The individual decision verifies its concrete destinations, audience and intent-to-outcome scenario before claiming its own completion.

Verified outcome (8.4.3): retain the existing Academics course-catalog subpage in the opening demo and the suite drill-downs `#/catalog-manager/releases`, `#/catalog-manager/source-review` and `#/registrar/publication-gate`. No additional top-level catalog route, shell or registry edit is needed. The public-course task finishes through the shared Ask/read result; a staff drill-down is justified for comparing source conflicts, inspecting releases and entering structured publication-gate limits.

Intent-to-outcome: a learner asks what a course covers; the shared router selects `highered.catalog.course-search` or `course-detail` (GET `/v1/catalog/course-search` or `/v1/catalog/course-detail`) and the person explicitly reads the result. These return published public course facts, not student records. Program comparison uses `highered.catalog.program-catalog`. An unknown course or unpublished data remains not loaded/not found rather than an invented answer. No module navigation is required to answer the question.

Audience and access: the opening demo's Academics view is visible to student-full, student-part and educator personas through getVisibleProjectTree; those fixture personas do not grant authenticated API authority. The suite catalog-manager destination has an explicit catalog-manager platform binding. Publication decisions require the registrar binding; a catalog manager cannot approve their own release. Staff source review and publication stay on their existing governed request/approval/audit paths. A student cannot navigate those staff routes by editing a hash.

Evidence: src/portal-data-platform.js, src/academics-workspace.js, packages/ui-catalog/src/index.js and api.js, ui-suite suite.js, platform auth.js/api.js and academic.test.js. A store/render probe verified all three suite destinations, registry GET paths, live catalog binding, denied student staff-route navigation and unchanged grants. Existing root/browser and academic approval tests verify the surrounding behavior.

G-036: this decision adds no labels, allowed values, forms or date/currency output. Catalog dictionary/vocabulary authority stays with the existing domain. Shared shell language, formats, text size and motion are owned by 8.38.2/8.37.2/8.2.2; domain-view translation/accessibility limitations remain in the catalog UI epic. No localization retrofit is claimed by selecting an existing destination.

Implementation handoff: none is needed for this no-new-navigation outcome. Existing contextual reads and catalog staff surfaces are retained. A future scope that adds a catalog screen, routing vocabulary or access must first receive a separate reviewed build step; the missing top-level Atlas route alone is not such a requirement.

Dictionary, locale, translation and preference limitations remain explicit in the shared G-036 ownership paragraph above.

### Navigation decision: schedule-optimizer (8.4.4)

Aggregate outcome: retain the existing suite drill-down `#/scheduler/scenario` and the contextual read journey named above.

No new top-level demo destination or registry change is accepted by the aggregate decision. A fixture role switch is a presentation aid, never an authentication or permission grant.

The individual decision verifies its concrete destinations, audience and intent-to-outcome scenario before claiming its own completion.

Verified outcome (8.4.4): retain `#/scheduler/scenario`, `#/scheduler/scenario-gate` and `#/registrar/scenario-gate` as existing staff suite drill-downs. No new top-level demo route is needed. Staff asking about the current assignment/scenario can use the existing scenario read; visual comparison of conflicts and structured planning constraints justifies the existing drill-down. A student asking whether classes fit instead uses their own registration.schedule/course-search context, not staff optimization data.

Intent-to-outcome: an authorized scheduler asks to inspect a planning scenario, explicitly reads `highered.schedule-optimizer.scenario` or `simulation` (GET `/v1/schedule-optimizer/scenario` or `/v1/schedule-optimizer/simulation`), and sees the current modeled assignment/constraints. This does not claim a fresh solver result. Proposed planning inputs require the existing registrar review and scheduler handoff workflow; proposal, independent human decision and execution/audit remain separate. A contextual explanation can finish without module navigation; a comparison or structured constraint edit uses the existing view.

Delivery boundary: ui-scheduler currently has no platform binding, so these suite drill-downs are fixture demonstrations. Step 5.2.20 owns connecting that pilot to the platform. Solver/forecast integration remains 4.4.7; neither step is marked complete or replaced here. The existing server read path is not evidence that a fixture screen is live. No additional navigation or adapter build is accepted by this decision.

Audience and access: scheduler and registrar staff retain their distinct views and approval jobs. Students/advisors have no new optimizer scenario/simulation entitlement merely because broad workspace scopes appear in the Atlas; the academic endpoint's staff restriction still applies. A direct hash cannot turn a student into a scheduler. Fixture role switching is not an authenticated grant.

Evidence: packages/ui-scheduler/src/index.js and scenario views, ui-suite suite.js, src/contracts/gw-mcp-work-units.js, and platform academic.test.js/auth.js/api.js. A store/render probe verified all three existing destinations, registered GET paths, fixture-only binding status, denied student staff-route navigation and unchanged grants. Existing academic tests verify students cannot read staff scenarios and registrar handoff remains governed.

G-036: no labels, fields, formats or controls change here. Constraint/course labels and allowed values stay domain/dictionary authority. Existing fixture localization limitations remain explicit; 8.38.2/8.37.2/8.2.2 own shared shell preferences/formats, while 5.2.20 and the scheduler UI epic own adoption in its eventual live surface. No newly translated or live solver UI is claimed.

Dictionary, locale, translation and preference limitations remain explicit in the shared G-036 ownership paragraph above.

### Navigation decision: student-aid (8.4.5)

Aggregate outcome: retain the existing suite drill-down `#/aid/aid` and the contextual read journey named above.

No new top-level demo destination or registry change is accepted by the aggregate decision. A fixture role switch is a presentation aid, never an authentication or permission grant.

The individual decision verifies its concrete destinations, audience and intent-to-outcome scenario before claiming its own completion.

Verified outcome (8.4.5): retain existing suite #/aid/aid and #/aid/aid-appeals review views and the fixture #/aid-reviewer/aid-disbursement drill-down. No new top-level demo route is needed. A student's own aid-summary/disbursement question finishes through a shared contextual read. Comparing packages, reviewing evidence and entering an appeal reason justify the existing staff drill-downs.

Intent-to-outcome: a student asks when their aid is expected, explicitly reads highered.student-aid.aid-summary or disbursement (GET /v1/student-aid/aid-summary or /v1/student-aid/disbursement), and sees only their own published award/disbursement facts or an honest not-loaded response. Contextual answers require no module navigation. An appeal/loan change is an owning-domain proposal, never an autonomous model action; policy, consent, independent financial-aid review and execution/audit remain separate. The existing shared approval inbox handles only already wired work.

Audience and delivery: the aid role has a live platform binding for financial_aid_reviewer and aid-director; protected cross-student reads remain restricted to the aid office. Student-accounts and institution-admin are not substitutes for that role. ui-money's aid-reviewer disbursement view is still fixture-only; 5.2.21 owns its platform connection and is not marked complete here. A fixture role picker or edited hash grants no real aid-record access. Proxy access stays explicit-consent and read-only under 3.5.7; no proxy shell or write is introduced.

Evidence: packages/ui-aid/src/index.js and api.js, packages/ui-money/src/index.js, ui-suite suite.js, platform access-scope.js, authorization-matrix-expectations.js and student-aid tests. A store/render probe verified the three existing destinations, registry GET paths, live aid versus fixture reviewer bindings and unchanged grants. Existing authorization tests verify own-record, protected office, wrong-role and proxy boundaries.

G-036: no new fields, allowed values, money/date formats or messages are introduced by this decision. Award/status/amount authority stays with the dictionary and published domain records. Shared shell preference/formatting work is 8.38.2/8.37.2/8.2.2; domain aid translations and currency/date presentation retain their UI epic and 5.2.21 adoption scope. Choosing an existing view does not claim that every domain label is already translated.

Implementation handoff: no new navigation or registry build is accepted. Existing aid reads and review screens remain; the already scoped 5.2.21 platform pilot work owns fixture-to-live delivery. A later accepted screen or routing expansion needs its own reviewed build, rather than treating this missing Atlas demo route as permission.

Dictionary, locale, translation and preference limitations remain explicit in the shared G-036 ownership paragraph above.

### Navigation decision: aid-eligibility (8.4.6)

Aggregate outcome: retain the existing suite drill-down `#/aid-reviewer/eligibility` and the contextual read journey named above.

No new top-level demo destination or registry change is accepted by the aggregate decision. A fixture role switch is a presentation aid, never an authentication or permission grant.

The individual decision verifies its concrete destinations, audience and intent-to-outcome scenario before claiming its own completion.

Verified outcome (8.4.6): retain #/aid-reviewer/eligibility, #/aid-reviewer/aid-terms and #/aid-director/impact-gate as existing fixture suite drill-downs. No additional top-level demo route is needed. A learner's own eligibility/renewal question is a contextual answer; rule comparison, bounded scenario input and the independent approval gate justify staff drill-downs.

Intent-to-outcome: the person explicitly reads highered.aid-eligibility.eligibility or renewal (GET /v1/aid-eligibility/eligibility or /v1/aid-eligibility/renewal) for their own published facts. The result identifies missing/not-loaded information and does not promise an award or invent a legal conclusion. A rule simulation or exception request uses the existing owning-domain proposal path; a recommendation is not execution. Financial-aid review, independent aid-director approval, policy limits and audit evidence remain required. Ordinary status answers finish without module navigation.

Audience and delivery: financial_aid_reviewer and aid-director remain distinct office/approval responsibilities. ui-money currently has no platform binding for these views, so their rule controls are fixture demonstrations; 5.2.21 still owns live pilot integration. A served backend read is not proof of a live editor. A student cannot open staff rule controls by changing a hash; accounts/admin do not gain protected aid scope, and proxies gain no proposal or rule-edit authority.

Evidence: packages/ui-money/src/index.js and eligibility/impact views, ui-suite suite.js, src/contracts/gw-mcp-work-units.js, platform access-scope.js and authorization-matrix-expectations.js. A store/render probe verified all three destinations, registry GET paths, fixture-only bindings, denied student staff navigation and unchanged grants. Existing eligibility, simulation and authorization tests retain the separation between reading, proposing and approving.

G-036: this decision adds no labels, rule values, dates, ratios or controls. Dictionary/vocabulary and published rules remain authoritative; language/locale/text/motion come from the shared-preferences/formatting/shell steps 8.38.2/8.37.2/8.2.2 when adopted. Domain translations, locale-aware rule inputs and live-adapter accessibility remain with 5.2.21 and the aid-eligibility UI epic. No localization retrofit is claimed here.

Implementation handoff: no new screen/navigation/registry change is accepted. Existing fixture views and authorized reads suffice for this navigation decision; 5.2.21 remains the concrete existing build owner for platform delivery. Future missing capabilities need a separately reviewed build before being represented as available.

Dictionary, locale, translation and preference limitations remain explicit in the shared G-036 ownership paragraph above.

### Navigation decision: campus-life (8.4.7)

Aggregate outcome: retain the existing suite drill-down `#/student-affairs/announcements` and the contextual read journey named above.

No new top-level demo destination or registry change is accepted by the aggregate decision. A fixture role switch is a presentation aid, never an authentication or permission grant.

The individual decision verifies its concrete destinations, audience and intent-to-outcome scenario before claiming its own completion.

Verified outcome (8.4.7): retain suite-only staff drill-downs #/student-affairs/announcements, #/events-moderator/events and #/events-moderator/moderation. No additional top-level opening-demo destination is needed. Students find published events/clubs through contextual answers. Structured announcement authoring, audience/expiry inspection and moderation comparison justify the existing staff views.

Intent-to-outcome: a student asks which events or clubs are available, explicitly reads highered.campus-life.event-search or club-directory (GET /v1/campus-life/event-search or /v1/campus-life/club-directory), and receives only published/permitted event or club facts. No participant list, reported person's identity or protected student record is inferred. The answer completes without a module navigation step. RSVP/membership/message changes remain owning-domain proposals with current policy, consent and audit; an AI draft cannot publish itself.

Audience and access: ui-campus declares distinct events-moderator and student-affairs platform bindings. A moderator can draft and inspect permitted counts; student affairs independently reviews the audience, screening, publication window and expiry before an approved campus message reaches the student feed. The author cannot approve their own message. General staff keep only their existing scopes; a demo role switch or edited hash grants no real moderation authority. Proxies remain consent-bound/read-only, without a new suite role or message action.

Evidence: packages/ui-campus/src/index.js and api.js, ui-suite suite.js, src/contracts/gw-mcp-work-units.js and platform campus/authorization tests. A store/render probe verified all three existing destinations, both live role bindings, registered GET paths, denied student staff-route navigation and unchanged grants. Existing campus tests verify screening, independent approval and publication timing rather than treating navigation as permission.

G-036: no user-facing label, event/time field, audience value or new message is added by this decision. Domain dictionary/vocabulary and published event data remain authoritative. Shared shell locale/language/theme/text/motion is owned by 8.38.2/8.37.2/8.2.2; campus views retain their own translation/time-formatting/accessibility backlog. Existing-view selection is not a claim that domain messages are fully localized.

Implementation handoff: none for this no-new-navigation outcome. Existing contextual reads and live-bound staff drill-downs are retained. A later new top-level route, capability or permission requires a separately scoped reviewed build; an absent Atlas screen is not sufficient justification.

Dictionary, locale, translation and preference limitations remain explicit in the shared G-036 ownership paragraph above.

## Proxy role decision — 8.1.8

Outcome: deliberately exclude a new proxy suite shell for beta. Canonical `proxy` is the delegated family/sponsor identity in the design, demo and platform vocabulary; it is never a `student` alias or an office role. `packages/ui-suite/src/suite.js` registers no proxy role, and this decision does not add one. Initial intent: “Show the housing/meal/parking/event information this student authorized me to see.” An authorized contextual read is preferable to a second student dashboard; an invitation alone is not a delivered screen.

Current service boundary: `packages/platform-server/src/api.js` checks proxy identity, named student, work unit, current authorization and read effect; `authorization-store.js` holds the signed coverage/purpose/expiry and `auth.js` excludes non-delegable protected workspaces. A valid delegation does not grant proposals, approvals, moderation or another student's data. `access.proxy`/`access.denied` provide audit evidence; the student can see why access occurred. There is no accepted private-record AI context path here. A hypothetical chat client must use the same authorized read and consent boundary, not fetch records for the model by role name.

Reconciliation: 3.4.7 selected a student invitation matched to provider-verified email at first sign-in. **3.4.8 remains the invitation/linking build**, not proof that invitations or a proxy portal are already delivered. **3.5.7 is the delivered consent-bound read authorization**. Beta UI exclusion needs no shell-registration build. A future accepted proxy UI or private AI journey requires separately reviewed scope after access policy is configured; it cannot be inferred from this decision or from invitation delivery.

Related cell decisions retain their own owners: admissions 8.9.6, enrollment 8.9.13, academics 8.10.6, student-aid 8.11.7, dorms 8.14.4, food-plans 8.14.7, parking 8.14.11, campus-life 8.14.18, catalog 8.15.10, finances 8.18.6, aid-eligibility 8.18.11, programs 8.21.8, registration 8.23.7, records 8.23.11, schedule-optimizer 8.25.6 and student-id 8.26.8. For every cell, the role outcome is the same beta suite exclusion with existing consent-bound API reads only where the current service permits them; individual cell steps must still verify their domain path and may not claim a new screen or entitlement.

Access may be defined by institutional policy after identity and journeys exist, as directed by the user. The policy-enforcement handoff is 7.4.8; this does not assert that policy-configurable entitlements are already implemented. Changing policy never substitutes for the student's current delegation, subject match, mandatory privacy limits or independent approvals.

G-036: this documentation-only exclusion creates no dictionary field, label/value renderer, formatted count/date or translated control. Existing dictionary identities remain source-owned; a future shared client must use dictionary display labels and shared Intl helpers (8.37.2), language/locale/time-zone and saved theme/text-size/motion preferences (8.2.2/8.38.2). No claim is made that raw API values are translated or that an excluded shell applies visual preferences.

Verification scenario: a proxy with an active grant reads one covered unit for the named student; the same call for another student, uncovered unit, expired/revoked grant or a proposal is refused and audited. With no proxy suite shell, this ends at the existing authorized API result, not at a claimed live chat/inbox journey. Invitation and first-sign-in verification remains 3.4.8; no new human approval or module navigation is introduced by this decision.
