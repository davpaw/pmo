# Demo surface map, 2026-12-12

Decision record for the plan PR that adds epic 8.77. The interactive demo (`/demo`, source `src/portal-data-platform.js` `projectTree`) has 19 modules in two sections. The real modules are organised by role (`packages/ui-suite/manifests`, 18 packages, 33 role modules). This file maps each demo module's surfaces to the role modules that should hold them. Routes are read from the loaded suite; verify each mapping when its step starts.

## Principles

- One step per demo module (8.77.x). Each opts its role modules into `headerLayout: 'rail'` (step 8.2.5) and keeps the ask box as the main entry (G-037).
- A surface with no route today is a **gap**: the step records it and adds a follow-up step; it does not invent data or policy.
- Steps that touch `ui-student` share the `ui-student` serial group so two agents never edit it at once; the same for `ui-applicant` and `ui-campus` (6.1.80). A step that spans several packages is serialized by its primary package only; check `pmo brief` for overlaps.
- Step 8.2.6 (shared button and pill) waits until the first port lands so its screenshot review covers real demo-shaped screens.
- Student Health has no role module; its step is a decision.

## Map

| Demo module | Demo surfaces | Role modules and routes | Packages | Serial group |
| --- | --- | --- | --- | --- |
| Admissions | Recruitment funnel, Application status, Scholarship intake | Application status: applicant `journey` and `notices`, admissions `applications`. Recruitment funnel: recruiter `pipeline` (see Recruiting). Scholarship intake: aid `aid` (gap: no applicant-side intake route). | ui-applicant, ui-admissions | ui-applicant |
| Enrollment | Offer acceptance, Deposit and intent, Matriculation readiness | Offer acceptance: applicant `journey`. Matriculation readiness: registrar `enrollment`. Deposit and intent: gap, no route in any role module. | ui-applicant, ui-registrar | ui-applicant |
| Registration | Course search, Seat requests, Waitlist actions | Course search, Seat requests, Waitlist actions: student `registration` and `requests`; registrar `studio`; scheduler `scenario`. | ui-student, ui-registrar, ui-scheduler | ui-student |
| Academics | Course catalog, Advising, Learning plan | Course catalog: catalog-manager `releases`; student `registration`. Advising: advisor `inbox`; student `academic-support`. Learning plan: student `progress`. | ui-student, ui-advisor, ui-catalog | ui-student |
| Student Records | Transcript access, Attendance records, Grade review | Transcript access, Grade review: student `progress` and `profile`; registrar `record-corrections`. Attendance records: gap, no route. | ui-student, ui-registrar | ui-student |
| Finances | Billing, Aid eligibility, Work-study compliance | Billing: student `money`; student-accounts `accounts`. Aid eligibility: aid-reviewer `eligibility`; aid `aid`. Work-study compliance: gap, no route. | ui-student, ui-money, ui-aid | ui-student |
| Support | Success coaching, Disability access, Emergency support | Success coaching: support-coach `caseload`; student `academic-support`. Disability access and Emergency support: support-coach `routing`. | ui-student, ui-services | ui-student |
| Dorm Management | Room selection, Housing assignment, Resident support | Room selection, Housing assignment: student `housing`; housing-coordinator `housing`. Resident support: housing-coordinator `housing` (gap: no separate case view). | ui-student, ui-campus | ui-student |
| Cafeteria / Food Plans | Plan selection, Balance tracking, Dining accommodations | Plan selection, Balance tracking, Dining accommodations: dining-manager `dining`; student-accounts `plan-check` and `plan-terms`. Gap: no student-side dining route; add to student `housing` or a new route. | ui-student, ui-campus | ui-student |
| Student ID | Credential issuance, Access entitlements, Replacement requests | Credential issuance, Replacement requests: id-office `credentials` and `production`. Access entitlements: access-admin `access`. Gap: no student-side route (candidate: student `profile`). | ui-student, ui-services | ui-student |
| Parking | Permit selection, Lot access, Citation appeals | Permit selection, Lot access, Citation appeals: parking-manager `parking`. Gap: no student-side route. | ui-student, ui-campus | ui-student |
| Student Health | Health intake, Appointments, Care follow-up | No role module has health surfaces. Agent `student-health` exists (step 1.5.3). Decision needed first: owner, privacy classification and where the student reaches it. | ui-student | ui-student |
| Recruiting | Campaign periods, Prospect cohorts, Recruiter routing | Campaign periods: recruiter `campaigns`. Prospect cohorts: recruiter `cohorts`. Recruiter routing: recruiter `targets`; enrollment-manager `targets`; talent-lead `targets`. | ui-recruiting | - |
| People & Roles | Org chart, Role assignments, Access review | Org chart: gap, no route. Role assignments: access-admin `access`; department-admin `access`. Access review: `reviews` and `separation` in both. | ui-services | - |
| Programs | Curriculum design, Accreditation, Program health | Curriculum design: curriculum-lead `revisions`, `rules`. Program health: curriculum-lead `program-reviews`; dean `inbox`. Accreditation: gap, no route. | ui-programs | - |
| Operations | Scheduling, Facilities, Budget operations | Scheduling: scheduler `scenario`, `inbox`; operations `studio`. Facilities and Budget operations: operations `ops` (check coverage). | ui-operations, ui-scheduler | - |
| Campus Safety & Security | Incident queue, Dispatch board, Access control | Incident queue, Dispatch board: safety-responder `safety`. Access control: access-admin `access`. | ui-campus | ui-campus |
| Compliance | Policy tracking, Risk reviews, Audit logs | Policy tracking: policy `policy-library`, `policy-findings`. Risk reviews: policy `policy-review`. Audit logs: auditor `audit`. The demo has only a generic page for this module. | ui-policy, ui-auditor | - |
| Reports & Analytics | Enrollment analytics, Retention scorecards, Faculty workload | Enrollment analytics, Retention scorecards: institutional-research `metrics`; executive `forecast`. Faculty workload: gap, no route. The demo has only a generic page for this module. | ui-reports, ui-executive | - |

## Section groups

- **Student section (12):** Admissions, Enrollment, Registration, Academics, Student Records, Finances, Support, Dorm Management, Cafeteria / Food Plans, Student ID, Parking, Student Health.
- **Institution section (7):** Recruiting, People & Roles, Programs, Operations, Campus Safety & Security, Compliance, Reports & Analytics. Compliance and Reports & Analytics have only a generic page in the demo.

## Gaps recorded (no route today)

Scholarship intake (applicant side), Deposit and intent, Attendance records, Work-study compliance, Resident support case view, student-side Dining, Student ID and Parking, Student Health (all), Org chart, Accreditation, Faculty workload.

## Ordering

All steps depend on 8.2.5 (rail layout) and 8.1.31 (module manifests), both complete, so they can start now. Student-facing steps may also use 8.27.27 (student rail) when it lands; 8.27.29 decides the per-role order for the rest.

## Outcome of 8.77.3 (Registration)

Audited 2026-12-12 against the loaded suite. Demo surfaces: Course search, Seat requests, Waitlist actions.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Course search | No student route searches the catalog. Student `registration` shows dates and generated schedule options. | UI gap. Work units exist: `highered.registration.course-search`, `highered.catalog.course-search`, `highered.catalog.course-detail`, `highered.academics.course-fit` (all read) |
| Seat requests | Student `requests` lists the student's proposals; student `registration` has the Use button for a schedule option. | UI gap. Work units exist: `highered.registration.registration-change`, `override-request`, `hold-clearance` (propose) |
| Waitlist actions | Nothing for a student; the seat-availability rule trace is read-only. | UI gap. Work unit exists: `highered.registration.waitlist` (propose) |
| Scenario and registrar screens (staff side) | scheduler `scenario`, `inbox`, `scenario-gate`; registrar `studio`, `enrollment`. | Present; now on the rail layout |

Decisions:

- `ui-scheduler` (scheduler, registrar scenario roles) and `ui-registrar` opt into `headerLayout: 'rail'`.
- `ui-student` does not opt in here: step 8.27.27 moves the student desktop view to the rail and owns that change and its header tests.
- The registry (`src/contracts/gw-mcp-work-units.js`) already has the work units for all three surfaces, so these are screen gaps, not contract gaps. Skeleton UIs showing the workflow and coverage are proposed first (plan branch, epic 8.78); real screens follow once the owner has reviewed them.

## Outcome of 8.77.1 (Admissions)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Recruitment funnel, Application status, Scholarship intake.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Application status | Applicant `journey` and `notices`; admissions `applications` (queue, committee review, offers). | Present; both modules now on the rail layout |
| Recruitment funnel | Recruiter `pipeline` in `ui-recruiting`. | Present; ported in 8.77.13 (Recruiting) |
| Scholarship intake | Aid `aid` is staff side. No applicant route takes a scholarship application. | Gap, recorded; no data or policy invented |

Decisions:

- `ui-applicant` and `ui-admissions` opt into `headerLayout: 'rail'`; the ask box leads the rail on every route (tests in each package).
- The applicant-side Scholarship intake needs an owner and a work unit before any screen; it is a follow-up for the plan, not part of this step.
## Outcome of 8.77.13 (Recruiting)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Campaign periods, Prospect cohorts, Recruiter routing.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Campaign periods | Recruiter `campaigns`. | Present; on the rail layout |
| Prospect cohorts | Recruiter `cohorts`. | Present; on the rail layout |
| Recruiter routing | Recruiter, enrollment-manager and talent-lead `targets`; both approvers also keep their decision `inbox`. | Present; on the rail layout |
| Recruitment funnel (listed under Admissions) | Recruiter `pipeline`. | Present; on the rail layout, closes the 8.77.1 cross-reference |

Decisions:

- `recruiter`, `enrollment-manager` and `talent-lead` opt into `headerLayout: 'rail'`; the ask box leads the rail on every route (`rail.test.js`).
- No gaps: every demo surface of this module has a route, so no follow-up step is needed.
## Outcome of 8.77.14 (People & Roles)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Org chart, Role assignments, Access review.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Org chart | No role module has an org chart route. | Gap, recorded; no data invented |
| Role assignments | Access-admin and department-admin `access`. | Present; on the rail layout |
| Access review | Access-admin and department-admin `reviews` and `separation`. | Present; on the rail layout |

Decisions:

- `access-admin` and `department-admin` opt into `headerLayout: 'rail'`; the ask box leads the rail on every route (`rail.test.js`).
- `support-coach` and `id-office` in the same package stay on their current layout; they belong to the Support and Student ID ports (8.77.7, 8.77.10).
- The Org chart needs an owner and a data source before a screen; it is a follow-up for a plan branch (G-027).
## Outcome of 8.77.15 (Programs)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Curriculum design, Accreditation, Program health.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Curriculum design | Curriculum-lead `revisions` and `rules`. | Present; on the rail layout |
| Program health | Curriculum-lead `program-reviews`; dean `inbox`. | Present; on the rail layout |
| Accreditation | No role module has an accreditation route. | Gap, recorded; no data invented |

Decisions:

- `curriculum-lead`, `curriculum-committee` and `dean` opt into `headerLayout: 'rail'`; the ask box leads the rail on every route (`rail.test.js`).
- Accreditation needs an owner and a data source before a screen; it is a follow-up for a plan branch (G-027).
## Outcome of 8.77.16 (Operations)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Scheduling, Facilities, Budget operations.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Scheduling | Scheduler `scenario` and `inbox` and the registrar scenario screens (rail layout since 8.77.3); operations `studio`. | Present; on the rail layout |
| Facilities | Operations `ops` reads the `facility-status` resource (facility status and recorded maintenance). The screen says a combined campus exception board is not available. | Present as a read; the combined board is a gap, recorded |
| Budget operations | No budget resource or route in `ui-operations`. | Gap, recorded; no data invented |

Decisions:

- The `admin` role (operations) opts into `headerLayout: 'rail'`; the ask box leads the rail on every route (`rail.test.js`).
- The combined campus exception board and Budget operations need an owner and a work unit first; they are follow-ups for a plan branch (G-027).
## Outcome of 8.77.18 (Compliance)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Policy tracking, Risk reviews, Audit logs.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Policy tracking | Policy `policy-library` and `policy-findings` (also `policy-drafts`, `policy-simulation`, `policy-history`). | Present; on the rail layout |
| Risk reviews | Policy `policy-review`. | Present; on the rail layout |
| Audit logs | Auditor `audit`. | Present; on the rail layout |

Decisions:

- `policy` and `auditor` opt into `headerLayout: 'rail'`; the ask box leads the rail on every route (a `rail.test.js` in each package).
- The demo has only a generic page for this module, so the real screens set the design. No gaps.
## Outcome of 8.77.19 (Reports & Analytics)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Enrollment analytics, Retention scorecards, Faculty workload.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Enrollment analytics | Institutional-research `metrics` and `library`; executive `forecast`. | Present; institutional-research on the rail layout, executive deferred (see decisions) |
| Retention scorecards | Institutional-research `metrics`; executive `forecast`. | Present; institutional-research on the rail layout, executive deferred (see decisions) |
| Faculty workload | No role module has a faculty workload route. | Gap, recorded; no data invented |

Decisions:

- `institutional-research` and `data-steward` opt into `headerLayout: 'rail'`; the ask box leads the rail on every route (`rail.test.js`).
- `executive` (`ui-executive`) stays on the compact header for now. With the rail layout its Forecast browser test fails in Spanish at 320px: the answer card widens the page because `.ds-main` (shared-ui `patterns.css`) is a grid with an `auto` column. The fix is `grid-template-columns: minmax(0, 1fr)` in shared UI, which this step may not edit; it is a follow-up for a plan branch, after which the executive opts in.
- The demo has only a generic page for this module, so the real screens set the design.
- Faculty workload needs an owner and a data source before a screen; it is a follow-up for a plan branch (G-027). It is an Educator surface, so its design reference is the Teach Portal (`/demo#teacher-portal`).
## Outcome of 8.77.4 (Academics)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Course catalog, Advising, Learning plan.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Course catalog | Catalog-manager `releases`, `source-review` and `publication-gate`; registrar `inbox` and `publication-gate`. Student `registration` shows dates and generated schedule options, not the catalog. | Staff side present; on the rail layout. Student-side catalog browsing is a UI gap (work units `highered.catalog.course-search` and `course-detail` exist, see 8.77.3) |
| Advising | Advisor `inbox`; student `academic-support`. | Advisor on the rail layout; student screen follows the student rail (8.27.27) |
| Learning plan | Student `progress`. | Present; student screens stay on their current layout until 8.27.27 |

Decisions:

- `advisor` and `catalog-manager` opt into `headerLayout: 'rail'`, and so does the registrar's catalog module, so the registrar's role has one layout whether it opens scenarios (8.77.3) or catalog publication. The ask box leads the rail on every route (`rail.test.js` in `ui-advisor` and `ui-catalog`).
- `ui-student` does not opt in here: step 8.27.27 owns the student desktop rail and its header tests, as recorded for 8.77.3.
- Academics is visible to the Educator persona in the demo; the Educator design reference is the Teach Portal (`/demo#teacher-portal`). There is no educator role module, so no educator screen is added here.
- Student-side catalog browsing is already a recorded UI gap (8.77.3); no new gap.
## Outcome of 8.77.17 (Campus Safety & Security)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Incident queue, Dispatch board, Access control.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Incident queue | Safety-responder `safety` reads incident counts (`/v1/safety/incident-status`) and lists escalation and disclosure requests. | Present as counts and requests; a per-incident queue is not on that screen. Recorded as a gap |
| Dispatch board | Nothing in `ui-campus` mentions dispatch. | Gap, recorded; no data invented |
| Access control | Access-admin `access` (`ui-services`). | Present; on the rail layout since 8.77.14 |

Decisions:

- `safety-responder` opts into `headerLayout: 'rail'`; the ask box leads the rail on its route (`rail.test.js`).
- The other `ui-campus` roles (housing, dining, parking, events, student affairs) are not part of this demo module and stay as they are; Dorm Management, Cafeteria and Parking ports (8.77.8, 8.77.9, 8.77.11) cover theirs.
- The per-incident queue and the dispatch board need an owner, a data source and privacy review before a screen; they are follow-ups for a plan branch (G-027).

## Outcome of 8.77.2 (Enrollment)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Offer acceptance, Deposit and intent, Matriculation readiness.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Offer acceptance | Applicant `journey` shows the open offer with its deadline and an accept action (`renderOffer`, demo). | Present; on the rail layout since 8.77.1 |
| Deposit and intent | The deposit amount and its payment are part of the same offer card in the applicant journey. There is no separate deposit or intent-to-enroll route in any role module. | Partly present inside Offer acceptance; a separate deposit and intent screen is a gap, recorded |
| Matriculation readiness | Registrar `enrollment` reads `highered.enrollment.matriculation` (the pipeline read). | Present; on the rail layout since 8.77.3 |

Decisions:

- No code change: `applicant` (8.77.1) and `registrar` (8.77.3) are already on `headerLayout: 'rail'`, with the ask box first, and their `rail.test.js` files cover every route including `journey` and `enrollment`.
- This corrects the surface map, which listed Deposit and intent as having no route: the deposit is shown on the offer card, so only the separate intent-to-enroll step is missing.
- The intent-to-enroll step needs an owner and a work unit before any screen; it is a follow-up for a plan branch (G-027).
## Outcome of 8.77.5 (Student Records)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Transcript access, Attendance records, Grade review.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Transcript access | No student route shows or requests a transcript. Student `progress` is degree progress and `profile` is the person's profile. The registrar's access-reason suggestions include "Transcript correction review", but there is no transcript screen. | Student-side UI gap, recorded; no data invented |
| Grade review | Registrar `record-corrections` handles correction requests (wrong grade, legal name). Student `progress` shows degree progress, not grades. | Staff side present and on the rail layout since 8.77.3; a student-side grade review is a gap, recorded |
| Attendance records | Nothing in `ui-student` or `ui-registrar` mentions attendance. | Gap, recorded; no data invented |

Decisions:

- No code change: the registrar is already on `headerLayout: 'rail'` (8.77.3), and `ui-student` does not opt in here because step 8.27.27 owns the student desktop rail.
- Transcript access, a student-side Grade review and Attendance records each need an owner, a data source and a privacy classification before a screen (student records are consent-bound); they are follow-ups for a plan branch (G-027).
- Student records are also visible to the Educator persona in the demo; the Educator design reference is the Teach Portal (`/demo#teacher-portal`).

## Outcome of 8.77.6 (Finances)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Billing, Aid eligibility, Work-study compliance.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Billing | Student `money`; student-accounts `accounts` (also `reconciliation`, `plan-check`, `plan-terms`). | Staff side on the rail layout; the student screen follows the student rail (8.27.27) |
| Aid eligibility | Aid-reviewer `eligibility` (also exceptions, disbursement, multi-year, terms); aid `aid` and `aid-appeals`. | Present; on the rail layout |
| Work-study compliance | The only work-study mention is a cohort label in the suite population list; no role module has a route. | Gap, recorded; no data invented |

Decisions:

- `student-accounts`, `aid-reviewer`, `aid-director` (`ui-money`) and `aid` (`ui-aid`) opt into `headerLayout: 'rail'`; the ask box leads the rail on every route (`rail.test.js` in each package).
- `ui-student` does not opt in: step 8.27.27 owns the student desktop rail.
- Work-study compliance needs an owner, a data source and a policy before a screen; it is a follow-up for a plan branch (G-027).

## Outcome of 8.77.7 (Support)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Success coaching, Disability access, Emergency support.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Success coaching | Support-coach `caseload`; student `academic-support`. | Coach side on the rail layout; the student screen follows the student rail (8.27.27) |
| Disability access | Support-coach `routing`. | Present; on the rail layout. No student-side route of its own |
| Emergency support | Support-coach `routing`. | Present; on the rail layout. No student-side route of its own |

Decisions:

- `support-coach` opts into `headerLayout: 'rail'`; the ask box leads the rail on both routes (`rail-support.test.js`).
- `ui-student` does not opt in: step 8.27.27 owns the student desktop rail.
- The student reaches Disability access and Emergency support only by asking or through `academic-support`; whether they need their own routes (they carry sensitive disclosures) is a decision for the owner, recorded as a follow-up for a plan branch (G-027), not a screen added here.

## Outcome of 8.77.8 (Dorm Management)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Room selection, Housing assignment, Resident support.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Room selection | Student `housing` (a student route; housing preferences are a request, never an assignment); housing-coordinator `housing`. | Coordinator on the rail layout; the student screen follows the student rail (8.27.27) |
| Housing assignment | Housing-coordinator `housing`; student `housing` shows the assignment. | Present; coordinator on the rail layout |
| Resident support | Housing-coordinator `housing` only; there is no separate case view. | Gap, recorded; no data invented |

Decisions:

- `housing-coordinator` opts into `headerLayout: 'rail'`; the ask box leads the rail on its route (`rail-housing.test.js`). Other `ui-campus` roles are ported with their own demo modules (8.77.9 Cafeteria, 8.77.11 Parking; the safety responder was done in 8.77.17).
- `ui-student` does not opt in: step 8.27.27 owns the student desktop rail.
- A Resident support case view needs an owner, a case model and privacy review before a screen; it is a follow-up for a plan branch (G-027).

## Outcome of 8.77.9 (Cafeteria / Food Plans)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Plan selection, Balance tracking, Dining accommodations.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Plan selection | Student Home carries a meal-plan choice inside the accepted-offer journey (`mealSection`); student-accounts `plan-check` and `plan-terms` (rail since 8.77.6). | Present for an accepted student on Home and for staff; there is no student dining route of its own |
| Balance tracking | Dining-manager `dining` shows how plans are pacing against the term and the pace tolerance (the food-plans rule). | Present; on the rail layout. Per-student balance is not shown there |
| Dining accommodations | No route or text in `ui-campus` or `ui-student` covers dietary or access accommodations. | Gap, recorded; no data invented |

Decisions:

- `dining-manager` opts into `headerLayout: 'rail'`; the ask box leads the rail on its route (`rail-dining.test.js`).
- `ui-student` does not opt in: step 8.27.27 owns the student desktop rail. This corrects the map, which listed student-side dining as having no route: plan selection exists on Home.
- A student dining route (balance, accommodations) and Dining accommodations need an owner, a data source and privacy review (accommodations are health-adjacent); they are follow-ups for a plan branch (G-027).

## Outcome of 8.77.10 (Student ID)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Credential issuance, Access entitlements, Replacement requests.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Credential issuance | Id-office `credentials` and `production`. Student Home has an ID card request (photo reference, pickup note) inside the accepted-offer journey (`idSection`). | Present; id-office on the rail layout, student request on Home |
| Access entitlements | Access-admin `access` (rail since 8.77.14). | Present; on the rail layout |
| Replacement requests | Nothing in `ui-student` or `ui-services` handles a lost, stolen or damaged card (the student assistant explicitly excludes those words from the ID answer). | Gap, recorded; no data invented |

Decisions:

- `id-office` opts into `headerLayout: 'rail'`; the ask box leads the rail on both routes (`rail-id.test.js`).
- `ui-student` does not opt in: step 8.27.27 owns the student desktop rail. This corrects the map, which listed no student-side route: the first card request is on Home.
- Replacement requests need an owner, a work unit and a revoke-and-reissue rule before a screen; they are a follow-up for a plan branch (G-027).

## Outcome of 8.77.11 (Parking)

Audited 2026-12-13 against the loaded suite. Demo surfaces: Permit selection, Lot access, Citation appeals.

| Demo surface | Present today | Status |
| --- | --- | --- |
| Permit selection | Parking-manager `parking` lists lots with their permit types and occupancy. No student route lets someone choose or buy a permit. | Staff view present; student-side permit selection is a gap, recorded |
| Lot access | Parking-manager `parking`: lots, permit type, how full each is (a sample reading, not a live count) and the crowded threshold rule. | Present; on the rail layout |
| Citation appeals | The same screen shows fines and the late-fine rule; nothing handles an appeal. | Gap, recorded; no data invented |

Decisions:

- `parking-manager` opts into `headerLayout: 'rail'`; the ask box leads the rail on its route (`rail-parking.test.js`).
- `ui-student` does not opt in: step 8.27.27 owns the student desktop rail.
- Student permit selection and Citation appeals need an owner, a work unit and an appeal rule (a person decides each appeal) before any screen; they are follow-ups for a plan branch (G-027).
