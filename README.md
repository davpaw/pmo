# HigherEd Portal

A skinable, scheme-driven opening portal scaffold for a multi-domain higher education platform.

## Goals

- Provide a single shell for the opening portal experience
- Support role-driven and status-aware navigation
- Separate Student and Institution domains cleanly
- Prepare for nested subprojects under each domain
- Model a layered security posture with multi-role and segregation-of-duties requirements
- Keep shared shell concepts lightweight while allowing each project area to use a purpose-built UI

## Role model

The portal currently illustrates the following roles:

- Guest
- Recruit
- Enrollee
- Full-time student
- Part-time student
- Staff
- Educator
- Institution admin

A user can carry more than one role at a time, and the visible menu updates automatically based on the combination.

The demo now includes switchable session scenarios so you can preview how the portal changes for guests, recruits, enrollees, students, staff, educators, and institution admins.

Navigation now supports domain-level, module-level, and subproject-level views, so each visible portal area can act as a placeholder for future nested subprojects.

## Security principles

- A user’s menu and content are generated from their effective roles and status.
- Separation of duties is enforced in the portal logic and described in the UI.
- The shell is designed to prevent self-service action conflicts, especially when a staff member is also a student.

## Experience model

- Shared shell concepts cover identity, navigation, policy context, theming, and role awareness.
- Each module can adopt a different workspace pattern such as journey, case, analytical, governance, or administration views.
- `Person` and `Organization` are first-class domain objects, each with hierarchy and subtype concerns that can shape UI and access rules.
- Rule-heavy domains should share a common engine pattern: ordered active rules, field/operator/value matching, guardrail outcomes, explanation traces, and feedback loops from real results.
- Organizational structure is soft-coupled: governance can be inherited, peer entities can share selected structures or people, and some entities can remain intentionally independent.
- At the simplest level, the institution acts as provider, the student as customer, and staff as employees operating the service model.
- Student-facing flows ultimately work toward rule-based outcomes such as degrees, certifications, grades, badges, or other credentials.
- Planning and progress must be configuration-driven because some programs are fixed-credit, while others are competency-based, exam-based, portfolio-assessed, or hybrid.
- Student finance must support mixed funding paths including cash, loans, financial aid, and grants.
- Payment operations should accommodate modern rails such as `ACH`, `Venmo`, `Cash App`, and other digital payment methods alongside institutional controls.
- Institutions must be able to offer multiple class types across time and place, constrained by room availability, instructor capacity, and the institutional calendar.
- Academic and registration workflows should treat the class schedule as supply that students consume through registration and program planning.
- Enrollment in this model means accepting an institutional offer and matriculating; class registration is a separate downstream process.
- The course catalog should be deeply searchable and faceted, with expandable entities and version-safe references so downstream applications do not break when courses, schedules, or rooms change.
- Courses, sections, schedules, rooms, and assignments are dynamic entities, and both students and teachers need their own schedule views over the same instructional supply.
- A class offering may vary by duration, difficulty, level, prerequisites, delivery type, seat caps, waitlist rules, restrictions, and related policy metadata.
- Registration should generate and validate full schedule options before submission, including checks for eligibility, prerequisites, conflicts, restrictions, and capacity logic.
- AI should be able to build schedule options `A`, `B`, and `C`, let the student edit them, re-check the rules, submit on the student’s behalf, fall back automatically if the preferred schedule fails, and notify the student over `SMS` as progress changes.
- When no compliant schedule can be submitted automatically, the system should route the case through advisor and registrar override workflows with delegated approval limits, rationale capture, and traceable calendar-impact handling.
- Registration orchestration should be modeled as explicit tasks with execution windows, branching step graphs, per-step history, and shared conversational intake across UI, `SMS`, and voice, following the same flow-construction ideas proven in `scheduler`.
- Staff should be able to describe a registration workflow in plain English and let AI draft the flow-designer graph, inferred steps, branches, notifications, and approval paths for human review and refinement.
- Waitlist handling should be a first-class workflow: AI should draft timed seat offers, backup-plan holds, reminder windows, accept/decline branches, and advisor escalation paths from plain-English instructions.
- Students should be able to declare hard or soft schedule restrictions such as work requirements, no Friday classes, no class before a chosen time, or no class after a chosen time, and the AI should honor those constraints when generating and re-ranking schedule options.
- Once a final schedule is confirmed, students should be able to download it as an `ICS` file or sync it to personal and school calendar accounts such as `Google Calendar` / `Gmail` or `Office 365` / `Outlook`.
- Calendar delivery should expose provider-specific connection, consent, token-expiry, and tenant-policy states so students can reconnect or fall back to manual export without losing their confirmed schedule.
- Calendar publishing should support recurring class meetings, one-off exceptions such as room changes or holiday skips, separate exam events, and traceable cancel/resync behavior when adds, drops, or section swaps occur.
- The product should be designed from explicit points of view: applicants, new students, returning students, and employee roles such as advisors, registrars, nurses, residence staff, and executives.
- Each workspace should start from the questions that audience is trying to answer rather than from a one-size-fits-all screen layout.
- Student-facing systems should be UI-forward and AI-assisted, combining conventional screens with conversational flows.
- The top-level `Student` domain should behave like a true student system workspace, grouping lifecycle, learning, support, and campus-life modules around daily student questions.
- The student home should be driven by the most common student questions from the use-case slides, turning prompts like what classes to take, what schedule applies, what remains, what is owed, and who to contact into first-class entry points.
- Each student module should map its top actions back to that same shared question catalog so answers stay consistent whether the student starts from home, search, AI chat, or a domain-specific workspace.
- The shared question catalog should also drive prioritized quick actions per student persona so recruits, enrollees, full-time students, and work-study learners see different first moves without changing the underlying answer model.
- Those quick actions should also react to live student status such as holds, aid state, waitlist offers, open tasks, and today’s schedule so the home surfaces the most urgent next move first.
- Urgency should be rankable, not just reactive: expiring waitlist offers, high-severity holds, near-term classes or appointments, and dense action queues should compete so the home can surface the single best next move first.
- That ranking should explain itself in plain English, so the student can see why something is first, such as an expiring waitlist offer, a blocking hold, or an event happening soon.
- The top-level `Institution` domain should behave like an operator workspace, grouping identity, programs, operations, safety, compliance, and reporting around governance and execution needs.
- `Programs` is now a distinct workspace too, centered on curriculum governance, accreditation, sequencing, portfolio health, and instructional quality controls.
- `Academics` and `Programs` should not assume every learner follows the same measurement model; progress logic, remaining requirements, and completion evidence should adapt to each program’s configured framework.
- `Programs` should expose reusable program templates so institutions can configure requirement groups, evidence types, thresholds, substitutions, and versioned completion rules without rewriting downstream workflows.
- Admissions, registration, academics, and programs should all be able to use the same underlying rules-engine pattern even when their decisions and outcomes differ.
- `Operations` is now a distinct workspace too, centered on scheduling, facilities, service constraints, escalation paths, and budget-aware operational execution.
- `People & Roles` is now a distinct workspace too, centered on org structure, role assignment, access review, governance inheritance, and separation-of-duties control.
- Conversational AI should support `SMS`, voice, and free-form NLP with memory, prompting, and learning across sessions.
- The institutional side needs strong revenue and yield management: recruit strong-fit students, manage offers against expected acceptance, fill seats, and distribute aid strategically.
- Academic and educator workflows should support instructional quality, progress measurement, lesson planning, pedagogy, grading, and student communications.
- Finance and operations should support `AR/AP`, cashiering, giving, physical plant, and asset management.
- Advising should work virtually or in person, support `SMS`, keep transcripts of sessions, assist advisors directly, and offer self-service paths to students when desired.
- Advising workflows should be authorable in plain English so AI can draft appointment booking, reminders, session support, transcript summarization, follow-up tasks, and cross-team referrals for advisor review.
- `Admissions` is the first distinct workspace in the scaffold, with a pipeline, yield signals, offer levers, and applicant-focused questions instead of only generic module placeholders.
- `Recruiting` is now a distinct institutional workspace too, centered on period-based campaigns, natural-language campaign/plan commands, a guided `New campaign` metadata workflow, requestable campaign dashboards, result notifications, suspect vs prospect workflows, cohort subdivision, recruiter and alumni routing, travel planning, academic-period scoring rubrics, plain-English workflow drafting, and scheduler-ready JSON export for downstream orchestration.
- Recruiting now also includes a cohort builder that blends paid, inbound, and prior-interaction data, applies dedupe and address normalization before routing, layers configurable intelligence like GPA, residency, sibling, and legacy signals, and can open the resulting slice on a `LogMap`-style territory view.
- The recruiting territory view is now interactive, so clicking a visible region reveals recruiter ownership, alumni routing, and travel or virtual follow-up suggestions for that exact slice.
- Admissions should also support direct-admissions patterns: institutions define profile-based criteria, qualified students receive automated admit decisions and scholarship offers, and staff work exception queues instead of reviewing every case manually.
- Admissions should integrate with external recruitment and enrollment tools in real time, syncing leads, inquiry activity, decisions, and counselor context while AI-guided messaging helps reduce late-cycle melt.
- Admissions should expose a concrete rule-builder surface so staff can author, prioritize, activate, and explain direct-admit and scholarship automation rules with traceable outcomes.
- `Finances` is now a distinct workspace too, centered on balances, aid, payment rails, queues, and finance-office operations rather than a generic module shell.
- `Enrollment` is now a distinct workspace too, centered on offer acceptance, deposit and intent management, matriculation readiness, and registrar-facing verification rather than class selection.
- `Registration` is now a distinct workspace too, centered on AI-built schedules, student edits, rules-based validation, automated fallback submission, `SMS` progress updates, and inventory-aware demand handling once a student is already matriculated.
- The core student lifecycle now reads plainly across the prototype: apply and recruit, move through admissions workflow and institutional decisioning, let the student accept or reject the offer, acknowledge the outcome, enroll, run matriculation workflow, register, run registration workflow, and then publish the resulting student status.
- That lifecycle is now modeled as a workflow of workflows, where each step owns its own versioned child workflow with draft, simulation, ready-to-activate, and active states.
- Every child workflow should support branch simulation before activation so institutions can test happy paths, fallback paths, manual review paths, and closed outcomes without mutating live student records.
- Admissions, enrollment, and registration now expose interactive simulation controls so teams can run all modeled paths, focus on unresolved branches, review parent-state readiness, and promote only when the workflow set is ready.
- The overview now includes an institution-facing lifecycle dashboard that chains admissions, enrollment, and registration into one parent workflow so operators can simulate the full student journey before making the lifecycle active.
- Registration should also expose a rule-builder surface so institutions can author the validation, fallback-order, inventory, and notification logic that powers AI-assisted schedule submission.
- `Academics` is now a distinct workspace too, centered on degree planning, advising, schedule fit, educator support, and AI/self-service guidance.
- `Student Records` is now a distinct workspace too, centered on transcripts, attendance, grade review, FERPA-aware disclosure, and audit-safe history handling.
- `Support` is now a distinct workspace too, centered on intake, triage, handoff, transcript-backed continuity, conversational routing, and cross-team care visibility.
- `Student Health` is now a distinct workspace too, centered on triage, appointments, protected records, privacy controls, and student/nurse workflows.
- `Campus Safety & Security` is now a distinct workspace too, centered on dispatch, incident response, controlled information sharing, and cross-team escalation.
- `Dorm Management` is now a distinct workspace too, centered on room selection, assignments, resident support, and integration with meal plans, safety, facilities, and student care.
- `Cafeteria / Food Plans` is now a distinct workspace too, centered on meal-plan selection, balance usage, accommodations, and integration with housing, billing, identity, and student wellness.
- `Student ID` is now a distinct workspace too, centered on credential issuance, access entitlements, replacement support, and identity links across dining, housing, safety, library, and parking.
- `Parking` is now a distinct workspace too, centered on permits, lot access, citation handling, and integration with identity, safety, events, facilities, and student billing.
- A complete institutional management system likely spans roughly thirty modules across student lifecycle, academic delivery, campus life, and institutional operations.
- Integration of bespoke applications is critical, including areas like campus safety, dorm management, cafeteria plans, parking, student health, library, and student ID.
- Existing project assets in `/Users/DP/projects` can anchor that integration fabric: `logmap-channels` for `SMS` and voice, `AIRouter` for AI model support, `query` for institutional knowledge access, `GW MCP` for external API/system connectivity, `BusMap` and `BusMap-mobile` for transit and parking access, `scheduler` for workflow orchestration, `rubberband-annotate` for guided help, `SMSAuth` for payment and sensitive SMS authorizations, and `spatialMap` for dorm and classroom spatial support.
- Recruiting campaign planning and dashboard logic should remain portable to `MarketCircle`; this repo should primarily own the HigherEd UI surfaces and local mock integration adapters.
- The recruiting workspace now models `MarketCircle` as three explicit operations — `campaign_plan_parse`, `campaign_draft_initialize`, and `campaign_dashboard_preview` — each with its own request schema, response schema, route metadata, and postable `curl` example.
- The recruiting workspace now also models `LogMap` as a cohort-map boundary so HigherEd can hand off governed cohort filters and hygiene signals for interactive territory slicing without moving source-of-truth ownership out of HigherEd.
- A `HigherEd -> AIRouter` handoff should send governed context into AIRouter’s `/ai/complete` contract, with HigherEd owning identity, permissions, live student state, and allowed actions while AIRouter owns provider/model selection and returns answer text plus structured intent.
- That handoff should be implementation-ready as explicit JSON request and response schemas, including HigherEd context payloads, routing hints, and a structured AI intent object that can trigger governed downstream workflows.
- The implementation contract should live in a reusable module such as `src/contracts/ai-router.js` so UI, orchestration, and integration code share one source of truth.
- The student AI workspace now models `AIRouter` as three explicit operations — `student_guidance_complete`, `student_schedule_support`, and `student_case_triage` — each with its own request schema, response schema, route metadata, and postable `curl` example.
- The student portal should generate its example AIRouter request from the active session scenario via reusable client code so the handoff stays aligned with the current student persona, status, and visible modules.
- The system must support worldwide use, including multi-language experiences, localization, time zones, regional calendars, and locale-specific formatting.
- Global readiness must extend to conversational AI, scheduling, notifications, payments, and compliance-aware institutional workflows.
- Student systems must support protected-data requirements including `FERPA`, `HIPAA`, and `DPR`/privacy-regime handling.
- Compliance features should include role-based access, consent and disclosure management, retention controls, auditability, and protected-record segregation.

## Run locally

Use Node 24 or newer (`.nvmrc` pins it; run `nvm use` if you use nvm).

```bash
npm install
npm run dev
```

Then use the `Session scenario` control in the left rail to change the active user persona, and the `Theme` control in the header to swap color schemes.

To enable live integration paths instead of mock previews, copy `.env.example` to `.env.local` (never edit `.env`). Model and retrieval tokens are read by the platform server only: set `HIGHERED_AI_AIROUTER_*` and `HIGHERED_QUERY_*` there, and turn on the browser paths with `VITE_AIROUTER_ENABLED=true` and `VITE_CATALOG_RETRIEVAL_ENABLED=true` alongside `VITE_PLATFORM_API_URL`. No browser build carries a model or retrieval token.

The Academic Catalog workspace can retrieve cited catalog passages from Query through the platform. Set `HIGHERED_QUERY_SERVICE_URL` (https) and `HIGHERED_QUERY_ACCESS_TOKEN` on the platform server; setup records the token's vault reference and rotation. The browser calls `GET /v1/platform/catalog-knowledge/documents` and `POST /v1/platform/catalog-knowledge/search` with the person's platform session. The platform sends the question only with the person's guidance consent, masks identifiers, forwards only the question, document IDs and a limit, and audits refusals without the question. The browser receives only the returned passages and citations, never the full catalog corpus.

The Pitt Catalog prototype uses a server-side catalog API for metadata, paged search, lazy subject slices, and individual course records. `npm --workspace @highered/catalog run dev` mounts it at `/api/catalog`; use `npm --workspace @highered/catalog run serve:api` for the standalone API. Set `VITE_CATALOG_API_URL` when the UI is served behind a different API origin and set `PITT_CATALOG_SOURCE` on the API host when the source model is not at its development path. The current Pitt source includes subject, program/major, class/course, level, credit, format, tag, and academic-period facets; campus and school remain disabled until an approved source enrichment supplies them.

## Buyer demo (one command, this machine only)

```bash
npm run demo:suite          # start; Ctrl-C stops everything
npm run demo:suite:stop     # stop a stack that another terminal started
```

One command starts the platform server on demonstration data, the real `ui-suite` and the suite showcase, waits until each answers, and prints the URLs (suite `http://127.0.0.1:5180`, showcase `http://127.0.0.1:5174/showcase/`, server on 8787). The URLs are also recorded in `.data/demo-suite/run.json` while it runs. Sign in as one of the simulated people the launcher lists; use `exec` (the executive role) for the provost story. Access is deny-by-default until an institution access policy is published, so the launcher also seeds one: on start the server drafts, has a second reviewer approve, and publishes a policy labelled "Demonstration access policy (synthetic demo data, not an institutional grant)" (the reviewed synthetic matrix in `packages/platform-server/src/access-policy.test-fixture.json`), so each persona opens the work units its role should and the ledger records who drafted, reviewed and published it. It is seeded only when demonstration data and the simulated sign-in are on, no database or real identity provider setting is present and the host is loopback; a real or non-local start publishes nothing, and data that already has a published policy keeps it. The browser reaches the server through the suite's own address, so no extra setting is needed.

It is local only. It binds `127.0.0.1`, signs in through the simulated identity provider and refuses to start with a reason when `NODE_ENV` is `production`, `HIGHERED_DATABASE_URL` is set, `PLATFORM_HOST` is not a loopback address, or real identity provider settings are present. It never deploys anything. `.env.local` is not loaded, so a demo cannot pick up a real database address or real keys; add `--with-env-local` to use the model keys in it. Other options: `--api-port`, `--suite-port`, `--showcase-port`, and `--reset` (empty the demo data first). `npm run demo` still serves the older fixture-only surfaces without the server.

## Start and stop helpers

```bash
npm run start:local
```

Alias commands are also available:

```bash
npm run start:launcher
npm run stop:launcher
```

- Installs dependencies when needed.
- Starts the Vite dev server in the background on `http://127.0.0.1:4173` by default.
- Writes runtime state to `.run/highered-vite.pid` and logs to `.run/highered-vite.log`.

```bash
npm run stop:local
```

- Stops the background dev server using the saved PID.

Optional overrides:

```bash
HOST=0.0.0.0 PORT=4174 npm run start:local
```

## Run the real app (sign-in is the entry)

```bash
npm run start:app
npm run stop:app
```

- Runs the demo stack (`scripts/demo-suite.mjs`): the platform API (simulated sign-in and demonstration data, this machine only), the ui-suite and the suite showcase. Open `http://127.0.0.1:5181/` and you are asked to sign in; after sign-in you return to the app.
- Everything is on `127.0.0.1`, and the suite proxies `/v1/` to the API, so the sign-in cookie, CORS and the return after sign-in share one origin. The cookie belongs to one host name, so a request at `localhost` (or any other name) is redirected to the same address on `127.0.0.1`; bookmark `http://127.0.0.1:5181/`.
- To pick a person, open `http://127.0.0.1:5181/v1/platform/auth/login`, or add `?login_hint=student` (also `advisor`, `registrar`, `bursar`, `admin`, `auditor`).
- Refuses to start when a port is already in use. `stop:app` ends only the stack `start:app` recorded; the log is `.run/app-stack.log`.
- Change ports with `APP_PORT` (5181), `API_PORT` (8787) and `SHOWCASE_PORT` (5182).

## Build

```bash
npm run build
```

## UAT Feedback Intake

Use the screen-batched UAT intake flow when collecting visual feedback from Rubber-band annotations and routing it through Jira into PMO developer assignments.

- SOP: [docs/UAT-ANNOTATION-JIRA-PMO-SOP.md](docs/UAT-ANNOTATION-JIRA-PMO-SOP.md)
- PMO step template: [docs/plans/UAT-SCREEN-STEP-TEMPLATE.json](docs/plans/UAT-SCREEN-STEP-TEMPLATE.json)

## Campaign Governance Plan

For multi-channel campaign composition, reusable approved content, cohort-bound sends, and cross-org ownership approvals, see:

- [docs/plans/CAMPAIGN-MULTICHANNEL-GOVERNANCE-PLAN.md](docs/plans/CAMPAIGN-MULTICHANNEL-GOVERNANCE-PLAN.md)

Choose local UI surfaces with `npm run ui` (terminal menu), `npm run ui -- --list`, or `npm run ui -- catalog workflow`. The [UI launcher guide](docs/UI-LAUNCHER.md) covers multiple selections, free ports, `--no-open` and configured external Scheduler/Workflow or other tools.
