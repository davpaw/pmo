# Next development steps for every pilot module

Planning review: 2026-11-27. Based on origin/main at 8cd6dfd, the PMO plan, pilot-suite/src/suite.js, the kernel platform/read-state code and role/domain entry points. This is a source and planning review, not a live-service or comprehensive runtime audit.

## Priority and dependencies

1. Implement 7.3.8 (execute route), then 5.2.1 (kernel + requests + student/advisor). The existing platform part tracks read/session states and a demonstration audit ledger; it is not yet the API transport. Shared requests currently owns local proposal and consent mutations, so it must be in adapter scope.
2. Implement 7.6.1 (registrar), then 7.4.5 (accessibility) and 7.6.2 (real-server/Postgres journeys). The latter also requires 7.5.4 and its other recorded prerequisites. Re-run brief/start for live eligibility.
3. After the GA beta, deliver shared lifecycle and governance integration, then independent module slices below. Finish with the 5.2.2 suite rollout gate. Completed backend steps are reusable foundations, not proof that screens use them.
4. Keep 7.9.8 student profile behind 7.9.2; keep 4.4.10 real-term scheduler work behind its registrar-extract and storage decisions. Neither is replaced by API integration.

Assumptions: “each pilot module” covers all 24 pilot-* packages. Preserve current beta priorities and post-beta freezes; reuse configured server identity, setup and existing work units. No new feature commitments, package rename, deployment or prototype retirement are implied. Missing server operations must become scoped follow-up work, never local production simulations. No blockers need answers merely to propose this plan.

### Campus API mapping (5.2.16)

Each of the six connected roles loads only its authorized office data. Housing reads available rooms and roommate matches; dining reads menu/service; parking reads availability; safety reads incident counts and disclosure requests; the events moderator reads published events, moderation reports and their own announcement proposals; student affairs reads its decision inbox and moderation reports. Incoming housing, dining, parking, safety and student-affairs decisions come from the server inbox. The UI filters to each office's work units and sends approve or reject with the proposal id, the revision shown and a reason. The moderator submits a campus-message proposal; student affairs must approve it before any publication. No unapproved message is presented as published.

Prototype rule edits for accessible beds, roommate matching, dining pace, parking crowding/fines, incident escalation, disclosure windows and moderation thresholds have no corresponding server proposal operation. They are unavailable in configured mode. The server may also report unpublished office records as not loaded; the UI does not substitute local fixtures. A real isolated server test confirms moderator, student-affairs and safety role boundaries and an unapproved announcement. Existing platform sign-in and setup are reused.

## Package-by-package next work

| Package | Next step | Concrete outcome |
| --- | --- | --- |
| pilot-kernel | 5.2.1 | API transport, sign-in/session recovery and honest read states. |
| pilot-requests | 5.2.1 | Server proposals, consent and access history; no local production approvals. |
| pilot-student | 5.2.1 → 7.4.5 / 7.6.2; later 7.9.8 | Own records and requests on the API, accessible journey, then private profile controls. |
| pilot-advisor | 5.2.1 → 7.4.5 / 7.6.2 | Authorized advisee reads and server decision inbox with consent and subject isolation. |
| pilot-registrar | 7.6.1 → 7.4.5 / 7.6.2 | Records, enrollment and corrections through signed-in, step-up-protected server flows. |
| pilot-lifecycle | 5.2.6 | Shared authoritative application-to-matriculation state. |
| pilot-governance | 5.2.7 | Server policy lifecycle and dictionary definition/draft operations. |
| pilot-policy | 5.2.8 | Draft, simulate, review and publish a policy with independent reviewers and stale-version rejection. |
| pilot-auditor | 5.2.9 | Read and verify authorized server audit evidence with redaction and explicit incomplete-history reporting; expose no mutation controls. |
| pilot-operations | 5.2.10 | Read server health and exception state and use authorized policy review; demo fault injection and local ledger recovery cannot act as production recovery. |
| pilot-executive | 5.2.11 | Read forecasts and manage authorized report subscriptions with suppressed aggregates and explicit delivery status. |
| pilot-applicant | 5.2.12 | Read only the signed-in applicant journey and notices; submit allowed application and offer responses and refresh authoritative status. |
| pilot-admissions | 5.2.13 | Read the authorized application queue and submit admissions decisions with server criteria, capacity checks and independent approval where required. |
| pilot-aid | 5.2.14 | Read aid packages and appeals and submit permitted aid proposals; distinguish applicant aid from continuing-student eligibility. |
| pilot-services | 5.2.15 | Connect support routing/referrals, ID replacement/access-fix and card production, access decisions and certification schedules for each of the four service roles. |
| pilot-campus | 5.2.16 | Connect housing, dining, parking, safety, events and moderation reads and decisions for all six campus roles; restrict sensitive incidents and disclosures. |
| pilot-recruiting | 5.2.17 | Connect pipeline, campaign and targeting views for recruiter, enrollment manager and talent lead; server policy and consent govern audience selection and sending. |
| pilot-programs | 5.2.18 | Connect revisions, impact, program reviews and committee/dean decisions; server policy chooses reviewers and escalation thresholds. |
| pilot-catalog | 5.2.19 | Connect releases, source review and publication gates; publication requests use server approval and execution status. |
| pilot-scheduler | 5.2.20 | Connect scenario, decision inbox and hand-off gates to server data and draft proposals; no local action publishes sections. |
| pilot-money | 5.2.21 | Connect eligibility, exceptions, disbursement, multi-year aid, accounts, reconciliation and plan checks for reviewer, director and accounts roles; changes use governed server outcomes. |
| pilot-reports | 5.2.22 | Connect report design/library and metric proposals for institutional research and data stewards; preserve suppression, purpose limits and independent review. |
| pilot-suite | 5.2.2 after module migrations | All-role composition acceptance, identity isolation and boundary checks. |
| pilot-ui | 5.2.3 | Keep frozen; decide the parity and archive bar after adapter delivery. |

### Admissions API mapping (5.2.13)

The connected applications route reads the authorized queue at `GET /v1/admissions/queue`. A reader submits a decision recommendation through `POST /v1/admissions/decision/proposals` with the application reference, recommendation, subject, access reason and rationale. The server checks published criteria, capacity and required independent approval; the UI shows the returned proposal id and lifecycle status and refreshes the queue. It never treats a proposal as an issued decision. No connected operation exposes the prototype's local file-opening event or direct applicant notice action; those remain local demonstration behavior only. No new configuration is needed.

## Review findings and acceptance

The former 5.2.2 named nine packages and omitted six domain pilots. It now remains the rollout gate so historical references stay meaningful, while 5.2.6–5.2.22 own reviewable shared-domain and per-package implementation. This avoids repeatedly editing shared domains in competing role branches. 5.2.1 now declares pilot-requests and the execute-route dependency rather than leaving local proposal mutation outside scope.

Every migration must inventory its routes/actions, reuse existing authorized operations, show unavailable states honestly, and prove configured and standalone behavior. The server remains authoritative for role checks, policy, consent, approvals and execution. Read-only audit journeys do not acquire writes merely to satisfy generic migration checks. Tests cover denied identity, missing data, expiry, retries and stale decisions where applicable, plus keyboard/focus behavior and role boundaries. New backend functionality or configuration requires reviewed scope and setup coverage before implementation.

No completed step is reopened. The package naming decision (5.2.4/5.2.5) remains separate. Scheduler API integration (5.2.20) does not claim a real registrar shadow run; 4.4.10 retains that work and its blocking questions. Services and campus historical references to 5.2.2 resolve through their new slices (5.2.15 and 5.2.16) into the retained suite gate.

### Connected student and advisor experiences (5.2.1)

Set `VITE_PLATFORM_API_URL` in the root local environment file to opt in. Without it, the existing offline experience is unchanged. Connected mode constructs no seeded state and uses the platform session's identity and roles. Production uses the college browser sign-in; host the API on the same origin or an approved credentialed CORS origin. `VITE_PLATFORM_DEV_TOKEN` is accepted only in a development build against loopback and is omitted from production bundles. Setup records the platform address and the existing sign-in credential references; no browser token value belongs in setup.

Student schedule, progress, money, support, requests, consent and access history use server records. Advisor inbox decisions carry the revision the reviewer saw. Approval and execution remain separate; execution needs verified step-up. The intent bar asks the server to select a service, then the person explicitly submits. Failed writes are not automatically retried. An uncertain submission stays visible; check the request list before making a new request. Authentication loss clears loaded records, and late responses cannot replace a newer session's data.

Verification includes real isolated platform launchers for both roles, cross-subject refusal, consent persistence, approval without execution, duplicate submission prevention, stale response isolation and production token exclusion. No college service or credentials were supplied; live college verification is not run. Other roles connect in their own 5.2 steps; configured mode never substitutes their demo screens.

### Scheduler API mapping (5.2.20)

Before implementation, observed scenarios and modeled demand/room-outage assumptions mapped to the existing scenario/simulation reads. Scenario approval, office decisions and review-only handoff use governed proposals. Reading/editing gate settings and section publication have no connected client operation and remain explicitly unavailable. The shared intent path remains available; the existing scenario view provides structured assumptions and visual comparison without adding a screen.

A request carries the assumptions actually displayed by the server; a changed or failed simulation cannot fall back silently to a different scenario. The handoff form references an approved visible server proposal and copies its assumptions. This client prerequisite is not a replacement for server policy: the server rechecks its current gate facts, reviewer assignments and separation of duties for every request/decision. Approvals and handoffs never publish sections, reserve rooms or enroll students. Missing, partial, denied, expired, stale and offline states cannot enable local actions; repeated requests are held and decisions carry the revision the reviewer saw.

Native labeled forms, whole English/Spanish messages, shared saved preferences and locale-formatted counts cover the connected view. Server-owned identifiers, status vocabulary and record text retain their published form; no currency or date field is introduced. The real isolated server journey verifies scenario approval, handoff preparation, refusal of self-approval and a model-only room-outage read. Standalone/suite regressions retain the demonstration. Existing sign-in and setup are sufficient.

### Lifecycle API mapping (5.2.6)

Before implementation, the current lifecycle actions were checked against the work-unit registry. Application status/requirements/queue, enrollment offer/matriculation/yield, aid summary/disbursement/eligibility and registration schedule have read routes. Evidence submission, admissions recommendation, offer acceptance/decline, loan response, onboarding tasks and registration changes have governed proposal routes. A proposal response is not a completed lifecycle transition; only refreshed server reads establish the outcome.

The initial 5.2.6 delivery identified missing initial application submission, whole-package aid release/hold/response, hold clearance and private notice receipts. Step 7.3.10 subsequently supplied those owner operations and updated the lifecycle, applicant, aid and registrar consumers. They now use observed revisions and governed execution; the old prototype transitions are not substituted. Document submission still accepts an existing evidence reference rather than uploading file bytes or claiming receipt of an external document.

### Applicant aid API mapping (5.2.14)

Aid staff read an identified person's applicant status, award summary and continuing-student eligibility through separate authorized reads, each requiring a record reference and an access reason. The aid appeals route reads the signed-in review inbox and visible proposals, showing only student-aid appeals and eligibility exceptions. A reviewer approves or rejects an inbox request by server proposal id and the revision they saw; the server checks independent review and rejects stale decisions. A financial aid reviewer may submit an eligibility rule simulation proposal; the returned id and status are shown without claiming the rule was applied. A real isolated server with no published institution facts refuses that proposal under policy, and the connected screen keeps the refusal and makes no local award change.

Step 7.3.10 added governed whole-package release/hold with an observed award revision and review evidence. It creates a request, not an immediate award change. The prototype's file-opening event remains a demonstration action; private decision notices and read receipts now come from the owner's notification inbox. No seeded applicant list substitutes for missing college data. The local demonstration remains available without a platform URL, using the existing sign-in and setup coverage.

### Recruiting API mapping (5.2.17)

Before implementation, pipeline/target inspection mapped to the authorized cohort read, campaign requests to governed proposals, and enrollment-manager/talent-lead decisions to their server-assigned inbox. Target filters, channels, approval limits, message editing and direct sending have no client-connected operation and remain explicitly unavailable. A campaign proposal is not a sent message. The server computes consent exclusions, deduplication and approval routing from its own audience facts; the request supplies only the target reference and the person's rationale.

The preserved adapter was updated across the package rename without discarding earlier work. Configured mode constructs no seeded campaigns or local action methods. Aggregate-only projections exclude person rows and ids. Requests preserve server ids, prevent duplicate/unknown-outcome retries and carry the displayed revision for decisions; missing, partial, stale, denied, expired and offline reads cannot authorize a write. English/Spanish whole messages, locale-aware count formatting, shared saved preferences and native labeled forms reuse the existing shell. Source-owned aggregate field vocabulary remains published by the service. An isolated real server verifies the consent-aware cohort and governed campaign route; standalone and suite tests cover the retained demonstration. Existing sign-in/setup is sufficient.

### Dictionary API prerequisite (7.3.11)

The platform reads the existing published dictionary from its records store. `GET /v1/platform/dictionary` supports definition search by `q`, `module` and `workspace`; `GET /v1/platform/dictionary/entities/:id` returns effective attribute definitions, origins, descendants and references. Only data stewards and institution administrators can use these routes. An unpublished dictionary reports `found: false, notLoaded: true`; no fixture is substituted.

`GET/POST /v1/platform/dictionary/drafts` lists or creates unapplied schema drafts. Creation requires a stable `requestId`, the published `expectedVersion`, a kind (`entity`, `descendant` or `extension`) and a supported definition. Contract/inheritance checks and compatibility classification run on a temporary candidate. The published dictionary is never changed. The same actor/request id returns the existing draft after restart; reusing it for different content or sending a stale dictionary version is refused. Unsupported fields, including record payloads, are rejected. Audit entries describe the draft request by identifiers, version and digest, without definition text or record values. Existing record storage and sign-in configuration apply; publishing dictionary changes remains outside this endpoint.

### Audit API mapping (5.2.9)

Connected audit reads `/audit`, `/audit/verify`, `/events`, `/retention` and `/retention/control` under `/v1/platform`. Sequence paging and event-type filtering perform authorized reads. Server verification is displayed as returned; a bounded page is never treated as proof of the full chain. Restricted stubs and protected counts remain redacted, and missing, denied or expired evidence has no local fallback. Retention is a report only: disposal, legal-hold changes and redaction mutations have no controls here. No new settings are needed.

The shared configured host now supports a read-only workspace: it hides the intent/submission controls and refuses write methods even when called directly. Native labelled read forms, the shared skip link and refresh control support keyboard use and error recovery. Tests cover isolated real-server evidence reads, role denial, expiry, redaction, incomplete/truncated history and the unchanged standalone demonstration. Interactive browser inspection was unavailable in this environment; the repository's browser smoke checks remain part of verification.

### Operations API mapping (5.2.10)

The connected operations route reads `/v1/platform/health` for overall status, `/v1/platform/audit/verify` for ledger integrity and `/v1/operations/facility-status` for recorded building and maintenance state. The connected studio reads `/v1/platform/policies?history=true` and `/v1/platform/policies/drafts`; a signed-in policy reviewer may submit a reasoned review against a server draft id. The server checks the role and independent review rules. An institution administrator without the reviewer role sees no review control.

The server has no combined campus exception board, per-service latency, event backlog or rate-limit totals equivalent to the local demonstration. Fault injection and recovery are also unavailable as connected operations. The route states these gaps and never constructs demo data or local recovery actions when configured. Without a platform URL, the original standalone operations demonstration remains available. No new settings are required.

### Governance API mapping (5.2.7)

The governance domain exposes shared connected controls for the policy, operations and reporting consumers. Policies and published version history come from `/v1/platform/policies`; draft creation, adoption, simulation, submission, independent review and publication use `/v1/platform/policies/drafts`. Threshold edits preserve the published policy's authority, safeguards and version. Server simulation and lifecycle responses are authoritative; a saved draft is not publication. Uncertain writes are retained without automatic replay, while a confirmed refusal may be explicitly retried after its prerequisite changes.

### Policy studio API mapping (5.2.8)

The studio route reads published policies and version history with `GET /v1/platform/policies?history=true` and current drafts with `GET /v1/platform/policies/drafts`. Its draft form uses `POST /v1/platform/policies/drafts`; the draft controls call the existing `adopt`, `simulate`, `submit`, `review` and `publish` endpoints for the server draft id. Every visible connected studio action has an existing server operation; none is unavailable. The role-specific controls follow the signed-in server roles, and the server enforces independent review, version checks and publication. A draft or simulation response never claims that a policy was published.

With no platform URL, the standalone policy studio retains its local demonstration. With a URL, the shared host renders only server records and its explicit loading, partial, missing, denied, expired-session or unavailable state. The policy package tests cover the connected module and local demonstration; the governance package test runs a complete draft-to-publication journey against an isolated real platform server. No new configuration is required.

Dictionary search, resolved attributes, origins, descendants and references use the definition-only dictionary endpoints. Guided forms submit institution entities, descendants or attribute extensions to the version-checked draft endpoint. They never read underlying record values or apply the proposed schema. Repeated forms retain an identity-bound request id. Dictionary publication is unavailable because no reviewed apply endpoint exists. Existing setup/sign-in is reused; these controls introduce no configuration. Consumers opt into author, reviewer or dictionary controls in their own migration steps; server authorization remains mandatory.

Verification includes a real isolated platform policy lifecycle, repeat/uncertain submission checks, stale version rejection, denied review, escaped definitions and unchanged offline demonstrations. Native labelled controls and the shared focus/refresh behavior are retained; no interactive browser was available for manual inspection.

### Catalog API mapping (5.2.19)

The catalog manager's releases route reads `GET /v1/catalog/course-search` for the release in force and `GET /v1/platform/proposals` for their own publication requests. Its request form submits `POST /v1/catalog/release-publication` with the draft release identifier; the server derives the gate facts from its own catalog, refuses a draft that breaks the gate (`POLICY_DENIED`) and otherwise creates a proposal for the registrar. The source-review route lists the person's source-review proposals and submits `POST /v1/catalog/source-review` with the course and the disputed field. The publication-gate route shows the outcome the server recorded on each release request. The standalone registrar reads catalog work units from `GET /v1/platform/inbox` and approves, declines or carries out a request through `/v1/platform/proposals/:id/(approve|reject|execute)` with the proposal id and the revision shown; execution needs a recent step-up and is reported as the server returns it.

Listing draft releases, listing open source conflicts with each source's value, and reading or changing the publication gate settings have no server operation. They are stated as unavailable in configured mode; the manager types the draft identifier, and the local gate form is never offered. Repeated submissions are held per signed-in person and content; only a refusal may be sent again. A stale screen's decision is not sent, and a server `PROPOSAL_CHANGED` asks the registrar to read the request again. With no platform URL, the labelled standalone demonstration is unchanged. An isolated real-server test covers the gate refusal, a source-review proposal, the registrar's decision, a stale decision and the step-up requirement. Existing sign-in and setup from 5.2.1 are reused; no new settings are needed.

### Money API mapping (5.2.21)

Before implementation, individual eligibility/renewal, disbursement, multi-year aid and account/plan checks mapped to their existing authorized reads; reconciliation mapped to the existing aggregate read. The current signed-in office inbox anchors the structured record-reference/access-reason form, which never displays unrelated inbox records. Staff must explicitly identify the person and state why access is needed; the server independently checks subject access. Plan checks read the actual account and server terms, never an invented client balance. The director sees governed rule requests and decisions rather than an unauthorized student-record lookup.

Rule simulation is a governed server proposal using domain-owned field ranges, not a locally applied threshold. Each office sees only its relevant proposal units; decisions carry the displayed server revision. Execution is separate and requires the server's current authorization and verified second factor. Missing/partial/denied/expired/stale/offline records never produce a seeded rule, local award or ledger mutation. Impact-gate, renewal-counter and payment-plan term editing have no connected operation here and remain explicitly unavailable. Existing shared intent/inbox flows and the current structured views are reused; no screen is added.

Reconciliation projects aggregate fields only and suppresses small counts using the domain floor. Individual reads remain server-authorized. English/Spanish whole messages, shared saved preferences and native labeled controls cover the connected views. Dates and numbers use the user's locale; declared ISO currencies are formatted as currency, while amounts lacking a declared currency retain their source cents denomination explicitly. Source-owned field labels, work-unit labels and record text retain their published vocabulary. Isolated real-server tests verify unpublished data and server policy refusals; proposal/duplicate/current-revision/step-up tests and standalone/suite regressions cover the remaining journey. Existing sign-in/setup is sufficient.

### Programs API mapping (5.2.18)

Revisions and impact read the authorized curriculum map; program reviews use visible server proposals, and committee/dean decisions use the current platform inbox revision. Before implementation the route inventory identified no registered operation to read or edit the dean threshold or execute program-record changes. Those controls remain explicitly unavailable. Approval records a server decision and does not claim that a program record changed. The server computes required reviewers from its own facts.

Configured mode never constructs demonstration actions or seeded records. Missing, denied, partial, stale and expired reads cannot enable a mutation. Submission preserves the server proposal id and prevents repeated writes; stale inbox decisions are refused. Impact uses only the suppressed `shown` projection, never raw counts or person rows. English/Spanish messages and locale-formatted counts use shared preferences; themes, motion and text size remain shared. Existing domain-owned program names and policy role identifiers retain their source vocabulary. Native labeled forms support keyboard input, and shared read notices provide reload/session recovery. The isolated real-server journey verifies proposal routing and decisions, with separate standalone and suite regressions. Existing 5.2.1 sign-in/setup is sufficient.
### Applicant API mapping (5.2.12)

Before implementation, the journey mapped application status and requirements, offer, matriculation, aid summary/disbursement and registration schedule to existing authorized lifecycle reads. Evidence reference, offer acceptance/decline, loan response, onboarding completion and registration changes submit proposals through the 5.2.6 adapter. A missing document on a known application can request evidence review; no document receipt or lifecycle completion is fabricated. Other missing, partial, refused, expired or unavailable reads cannot enable those request controls. Server ids and statuses remain authoritative, repeated submissions reuse their first result, and only refreshed records establish outcomes.

Step 7.3.10 closed the initial application, whole-package aid response and personal notice/read-receipt gaps. Application and aid requests carry the observed revision; only execution and refreshed records establish the result. Notices reads the caller's private notification inbox and records that person's read receipt, never the administrative delivery log. Shared notification settings still own preference changes. The self-service account uses its existing student permission; choosing the Applicant view grants no additional server authority. The standalone demonstration remains available without a configured API.

Existing shared intent and notification settings are reused; no screen or configuration is added. Connected forms use the lifecycle operation/field vocabulary with English/Spanish messages, shared preference-aware record formatting and native labels. Theme, text size and motion settings remain shared. Source-owned record text retains its published language. The isolated real launcher without institution data verifies honest not-loaded states and refusal to mutate; transport tests cover server proposals, duplicate/refused submissions and role boundaries.

### All-role suite rollout gate (5.2.2, 2026-12-05)

The executable matrix is in [rollout.test.js](../../packages/ui-suite/src/rollout.test.js). Every composed role signs in with a generated, verified OIDC identity matched to published fixture records. Its landing resources are read over real HTTP, unauthorized role changes are refused, and its applicable request or review runs through the composed host and owning domain. The auditor remains read only. Request creation and approval are not reported as execution.

The request matrix explicitly enables the local server's deterministic demonstration inputs for modeled program, recruiting and scheduling scenarios. Separate tests disable server demonstration data and verify all roles' actual read states without substituting browser seeds. Independently published student, staff, grade, aid and account inputs supply the record-dependent cases. Independent fixture colleges keep this wide matrix below the unchanged rate limit. These are local acceptance fixtures, not evidence of a live college or external provider. Step 7.6.2 separately verifies browser approval, verified-MFA execution, PostgreSQL persistence, restart and replay protection without demonstration data.

| Composed role | API read exercised | Applicable proposal journey | Explicit limit |
| --- | --- | --- | --- |
| `student` | Own proposals | Registration override request | No local registration outcome |
| `advisor` | Assigned decision inbox | Independent override approval | Approval is not execution |
| `policy` | Policies and policy drafts | Draft, simulate and submit a policy for review | No immediate rule publication |
| `registrar` | Decision inbox | Independent catalog-source review | No direct catalog or section publication |
| `auditor` | Ledger, events, verification and retention | Read-only refusal to mutate | No proposal or administrative write |
| `admin` | Health, audit verification and facility status | AI-routed work-order request | Fault injection and recovery controls stay unavailable |
| `executive` | Authorized enrollment aggregates | Report subscription request | Forecast tuning, report discovery and schedule editing stay unavailable |
| `applicant` | Application, offer, aid and registration reads | Initial application request | Evidence references do not upload external files |
| `admissions` | Admissions queue | Governed admission recommendation | A reader's offer read is denied; no local admission transition |
| `aid` | Aid decision inbox | Whole-package release request with observed revision | No immediate award change |
| `recruiter` | Consent-aware cohort | Student and workforce campaign requests | No direct sending or client-set approval limits |
| `enrollment-manager` | Recruiting inbox | Independent student campaign approval | No delivery claim |
| `talent-lead` | Recruiting inbox | Independent workforce campaign approval | No delivery claim |
| `curriculum-lead` | Curriculum map | Requirement-change requests using server revision references | Impact is modeled; no local program mutation |
| `curriculum-committee` | Program inbox | Review of a committee-assigned revision | No client-set review threshold |
| `dean` | Program inbox | Independent program-review approval | No direct program publication |
| `catalog-manager` | Published catalog and own requests | Catalog-source review request | No local release creation or publication |
| `scheduler` | Scenario and own requests | Scenario approval request from the current snapshot | No section publication or registrar shadow-run claim |
| `aid-reviewer` | Authorized lookup and money requests | Aid appeal review and eligibility-rule simulation request | Missing grade evidence refuses the simulation; no local threshold change |
| `aid-director` | Money decision inbox | Independent rule-simulation approval | Whole-package decisions use the separately authorized Aid view |
| `student-accounts` | Reconciliation and decision inbox | Independent payment-plan approval | No client-edited plan terms or recorded payment claim |
| `support-coach` | Case-routing aggregate and requests | Consented referral approval | No client-edited routing rules |
| `id-office` | Card-production aggregate and inbox | Replacement-card request approval | Approval does not claim a card was printed |
| `department-admin` | Published people directory | Role-removal request against an observed assignment | Full department certification roster stays unavailable |
| `access-admin` | Service inbox | Independent role-request approval | No browser-written permission grant |
| `housing-coordinator` | Housing, roommate and inbox reads | Visitor-request approval | Missing college records never become available rooms |
| `dining-manager` | Dining menu and inbox | Meal-plan request approval | No invented accommodation or meal-plan outcome |
| `parking-manager` | Availability and inbox | Permit-request approval | No payment or permit issuance claim |
| `safety-responder` | Incident counts, disclosures and inbox | Escort-request approval | No invented incident or disclosure outcome |
| `events-moderator` | Own proposals and moderation queue | Campus-announcement request | No immediate publication or message delivery |
| `student-affairs` | Campus decision inbox | Independent announcement approval | No delivery claim |
| `institutional-research` | Authorized report library | Design, save and request report publication | Custom metric and schedule editing stay unavailable |
| `data-steward` | Report decision inbox | Independent publication-request approval | A draft stays unpublished until owning-service execution |
| `educator` | Classes, gradebook, assignments, grade intake and LMS import held on the server | Grade entry, then a finalize request for a taught class, decided by the registrar | An instructor cannot read, write or finalize another instructor's class; a class waiting for the registrar refuses a write; no grade is final until the registrar approves |

All 34 standalone roles retain the explicit “Prototype. Fixture data, no network” label without a platform URL. Configured failures are tested in standalone and composed hosts and never construct demonstration records, grants or local mutation methods. The production composition remains only module wiring; boundary tests still enforce package ownership.

The real-server browser regression in [mobile-browser.test.js](../../packages/ui-suite/src/mobile-browser.test.js) changes from an advisor to a student in the same mounted host. Private decision reasons and typed requests are cleared, cached answers and prior permissions are removed, another student's request disappears, and a delayed prior inbox response cannot restore it. Shared presentation preferences remain preferences rather than authority.

The configured browser transport includes credentials. The HTTP adapter therefore returns both the exact configured origin and `Access-Control-Allow-Credentials: true` for allowed reads and preflights. Absent or unlisted origins receive no credential grant; existing authorization and CSRF checks still decide access. No new configuration, secret, package dependency or deployment is introduced by this gate.
