# AI-Native Alignment Plan

Aligns the HigherEd prototype with the "institutional operating system" vision:

1. **System of action** — intent → AI reasoning → automated workflow → human approval → transaction.
2. **Digital twin** — one semantic model of the institution, event-driven, predictive.
3. **Autonomous agents governed by machine-readable policy** — AI proposes → policy constrains → simulation tests → authorized human/agent approves → automation executes → system observes → AI learns.

## 1. Where the repo stands

Alignment is rated qualitatively: **Strong** (reusable now), **Partial** (pattern exists, not general), **Absent**.

| Vision element | Existing asset | Rating | Gap |
| --- | --- | --- | --- |
| Intent capture | `src/contracts/ai-router.js`, `src/integrations/ai-router-client.js` (`deriveAIRouterTaskForStudent`, `deriveAllowedActions`); student-portal AI ask panel; logmap-channels bottom bar | Partial | Intents are task labels, not a typed intent object with goal, constraints, and target entities. |
| Read / propose / write separation | `src/contracts/gw-mcp.js` (`authorizeGatewayMcpRequest`, scopes, step-up, consent for subscribe); `GW_MCP_WORK_UNIT_REGISTRY` with `effect` per unit | Strong (contract) | Authorization is shape-level. There is no proposal object, no enforced `propose` → `execute` link, and no backend; units are mostly `planned`. |
| Approval and exceptions | Mock approval UI in `src/module-screen-mockups.js`; `packages/student-records/src/certificate-records.js` (review → confer → issue, audit events); gradebook finalize/unlock | Partial | No generic approval queue, delegated limits, SLA/escalation, or exception inbox. |
| Machine-readable policy | `packages/aid-eligibility/src/sap.js` (versioned, effective-dated rules as data); admissions/registration rule-builder surfaces; `roleProfiles` and separation-of-duties text in `src/portal-data.js` | Partial | Rules are domain-local or prose. No shared policy schema, no decision point called at write time, no "AI may recommend but not execute" or approval-threshold policies. |
| Simulation before commit | `packages/schedule-optimizer` (hard constraints, weighted objectives, non-mutating scenarios); `packages/flow-designer` simulation; lifecycle workflow-of-workflows simulation | Partial | Simulators are siloed. There is no common `simulate(proposal)` that returns impact on aid, tuition, and graduation date. |
| Event model | `packages/demo-state/src/store.js` (event log capped at 100, BroadcastChannel sync); `setup-orchestrator` event-carrying runs | Partial | Local and tab-scoped. No event envelope, durable store, subscribers/projections, or temporal queries. |
| Digital twin / graph | `src/contracts/student-lifecycle.js` state machine; 49 domain models in `portal-data.js`; `catalog` versioned references | Partial | Entities are separate fixtures. There are no typed relationships (Student↔Program↔Requirement↔Aid↔Account…) and no cross-domain traversal. |
| Predictive and intervention | `packages/schedule-optimizer/src/forecasting.js`; demand/yield signals in recruiting and admissions | Partial | No current → probable → desired → intervention loop. |
| Autonomous agents | Module/work-unit ownership; MCP tool taxonomy; `packages/agent-runtime` | Partial | Eleven of the thirteen registry agents have deterministic definitions with tool bindings and declared hand-offs. No model drives them yet, and `student-health-agent` and `compliance-agent` have none. |
| Audit and learning | Per-feature audit trails in localStorage | Partial | No immutable audit, no outcome observation, no feedback into policy or ranking. |
| Fewer screens | Question-driven student home, urgency ranking, widgets | Partial | Staff surfaces are still module-by-module workspaces. There is no exception-first approver inbox. |

**Summary:** The contracts, ownership boundaries, simulators, and approval patterns that the vision needs are largely present. What is missing is the shared control plane that ties them together: policy decision point, proposal lifecycle, event backbone, twin projection, and agent registry. The plan below builds that layer by generalizing existing packages rather than adding new domains.

## 2. Design principles

- **Contracts first.** Add shared schemas under `src/contracts/`, with tests and a `scripts/validate-*.mjs` check, like the work-unit registry.
- **Generalize, don't rewrite.** Each new package is extracted from a working one (`sap.js`, `certificate-records.js`, `demo-state`, `schedule-optimizer`, `flow-designer`).
- **Model output is always a proposal.** Only the owning service executes, after policy and approval.
- **Policy is data.** Versioned, effective-dated, explainable, and evaluated by one decision point.
- **Domain ownership stays.** Agents act through the work units their module owns. No cross-module writes.
- **Compliance is a first-class policy input.** FERPA, HIPAA, and consent rules are policies, not UI notes.
- **Local-first, then server.** Each phase must run in the browser demo with the same interfaces a backend will implement.

## 3. Target architecture

```mermaid
flowchart LR
  U[Student / staff / channel: web, SMS, voice] --> I[Intent envelope]
  I --> A[Agent registry and router]
  A --> P[Proposal]
  P --> PD[Policy decision point]
  PD --> S[Simulation]
  S --> AP{Approval needed?}
  AP -- yes --> Q[Approval / exception queue]
  AP -- no --> X
  Q --> X[Execute via owning service]
  X --> E[Event log + audit]
  E --> T[Twin projections]
  T --> A
  T --> F[Forecast / intervention]
  F --> P
```

### Core shared objects

| Object | Purpose | Key fields |
| --- | --- | --- |
| `Intent` | Typed request from any channel | `id`, `subject`, `channel`, `goal`, `constraints[]`, `targetEntities[]`, `consentScopes[]` |
| `Proposal` | Reversible, human-readable plan of record changes | `id`, `intentId`, `agentId`, `steps[]` (work-unit ids + payloads), `rationale`, `citations[]`, `status` |
| `Policy` | Machine-readable rule | `id`, `version`, `effectiveFrom`, `appliesTo` (work-unit, role, entity), `condition`, `effect` |
| `PolicyDecision` | Result of evaluating a proposal | `allow`, `deny`, `requireApproval(role, limit)`, `requireConsent`, `recommendOnly`, plus `trace[]` |
| `SimulationResult` | Non-mutating outcome | `scenarios[]` (low/expected/high), `impacts` (aid, tuition, graduation date, capacity), `violations[]` |
| `Event` | Immutable fact | `id`, `type`, `entityRefs[]`, `actor`, `at`, `causedBy` (intent/proposal), `payload`, `policyVersions[]` |
| `AgentDefinition` | Declares an agent | `id`, `ownsModules[]`, `workUnits[]`, `canPropose`, `canExecute`, `handoffs[]`, `policySet` |

`Policy.effect` should cover the examples in the vision: prerequisite satisfied, aid condition met, spend over $50,000 needs approval Z, action needs student consent, and "AI may recommend but may not execute".

## 4. Phased plan

### Phase 0 — Vocabulary and contracts

- Add `src/contracts/intent.js`, `proposal.js`, `policy.js`, `event.js`, and `agent.js` with versioned schemas, builders, and validators.
- Extend `buildAIRouterRequest` so AIRouter can return a structured `Intent` or `Proposal` draft, not only answer text plus a task label.
- Map every `GW_MCP_WORK_UNIT_REGISTRY` entry to an owning agent id and a default policy set.
- Add `scripts/validate-agent-registry.mjs`, modeled on `validate-gw-mcp-work-units.mjs`.

**Exit:** every work unit has an owner agent and an effect, and all contracts have schema tests.

### Phase 1 — Policy decision point

- Create `packages/policy-engine`, generalizing `createSapPolicy`, `validateSapPolicy`, and `evaluateSapRequirement` into a shared policy model and `evaluatePolicies(proposal, context)`.
- Policy kinds: eligibility constraint, approval threshold, consent requirement, separation of duties, recommend-only, and time window.
- Move the separation-of-duties rules and role profiles in `src/portal-data.js` into policy data. Keep the UI text as generated explanations.
- Call the decision point from `authorizeGatewayMcpRequest` for `propose_action` and `execute_action`.
- Keep SAP as the first migrated policy set. Its existing tests must pass unchanged.

**Exit:** a write cannot be built unless the decision point returns `allow` or a satisfied `requireApproval`. Every decision has an explanation trace.

**Status:** done. The separation-of-duties rules and role profiles from `src/portal-data.js` are policy data in `packages/policy-engine/src/role-policies.js` (plan step 1.2.2); the portal reads them through the decision point.

### Phase 2 — Proposal, approval, and audit

- Create `packages/proposals` with the lifecycle `drafted → policy_checked → simulated → awaiting_approval → approved → executed → observed`, plus `rejected`, `expired`, and `rolled_back`.
- Generalize `certificate-records.js` (review, confer, issue, revoke with audit events) into the approval and execution state machine.
- Add an approval and exception queue with required role, delegated limit, rationale capture, due time, and escalation. Reuse the registration advisor/registrar override concepts.
- Add an append-only, hash-chained audit log in `packages/demo-state` that is separate from the 100-event UI cap. Record actor, intent, proposal, policy versions, and decision.
- Enforce `execute_action` requires an approved proposal id.

**Exit:** the mock "Review before execution" screens read from real proposals, and a test proves no execution without a valid approval.

**Status:** done. Built as `packages/proposals` (lifecycle, approval queue, escalation, single execution gate), `packages/demo-state/src/audit-log.js` (hash-chained log), a mandatory approved-proposal grant in the gateway, and the studio review screen in `src/demo-proposals.js`. Open: `certificate-records.js` is not yet migrated onto the proposal state machine, and the demo uses stand-in policies until each module publishes its own.

### Phase 3 — Event backbone and twin

- Define the event envelope. Make `demo-state` `update(change, event)` emit it, and add typed subscriptions alongside `subscribe(listener)`.
- Create `packages/institution-twin`:
  - Entity and relationship model: Student, Program, Requirement, Course/Section, Faculty, Room, AidAward, Account, Credential, Outcome.
  - Projections built from events (for example student progress, section supply/demand, aid risk). Projections rebuild from the log.
  - Query API: `getEntity`, `related(entity, relation)`, `asOf(time)`.
- Seed the twin from `sampleUsers`, the lifecycle state machine, the catalog model, and the aid and finance fixtures. Add a lifecycle-state projection first because `student-lifecycle.js` already defines it.
- Plan a server event store behind the same interface (document in `docs/`, implement in Phase 7).

**Exit:** a change in one workspace (for example an aid hold) appears in another workspace through projections, with no direct coupling.

**Status:** done. `demo-state` `update(change, event)` emits the full envelope to `packages/demo-state/src/event-backbone.js` (uncapped log, typed subscriptions `subscribeToEvents('aid.*', ...)`, cross-tab delivery); scenario loads and resets are events, not deletions. `packages/institution-twin` holds the entity and relation model, lifecycle, aid-risk and section-demand projections, `getEntity` / `related` / `asOf` / `rebuild`, and a seed from `sampleUsers` plus catalog-shaped plans. The server store is described in [EVENT-STORE-PLAN.md](EVENT-STORE-PLAN.md). Open: finance and degree-progress projections, and no workspace UI reads the twin yet (the exit is proven by a test that places a hold in one workspace and reads it from another).

### Phase 4 — Agent registry and orchestration

- Create `packages/agent-runtime` with `AgentDefinition` registration, tool binding to work units, and a hand-off protocol (agent A requests a proposal fragment from agent B under the original intent).
- Start with five agents that already have strong domain assets:
  1. **Registration/Scheduling** — registration A/B/C schedules, waitlist, schedule-optimizer.
  2. **Degree Audit/Academics** — program templates, requirement progress.
  3. **Financial Aid** — aid-eligibility SAP and student-aid.
  4. **Student Accounts** — finance-operations and finances.
  5. **Student Success** — coordinator that composes the other four.
- Add a workflow executor that runs `flow-designer` graphs against agents with retry, timeout, and compensation. The designer is already DAG-based and simulates.
- Agents may only use work units they own or have been handed. This is enforced in the runtime and checked by the Phase 0 validator.

**Exit:** the reference slice below runs end-to-end in the demo.

**Status:** done as code and tests; no UI calls it yet. `packages/agent-runtime` binds agents to work units they own, runs hand-offs under the original intent (declared, registered, cycle- and depth-limited), and merges fragments into one cited proposal that the proposal service re-checks. The workflow executor runs `flow-designer` graphs with retry (retryable failures only), timeout with abort, and compensation. Eleven of the thirteen registry agents are implemented: registrar, scheduling, advising, financial aid, student accounts, the student-success coordinator, admissions, enrollment, recruiting, campus services (card, parking, dining) and operations (reports, facilities). Financial aid and student accounts read live position, and each agent proposes only through steps it owns. `npm run validate:agent-registry` now checks the definitions against the registry. `requestProgramChange` runs the reference slice for `student-full` (bio to CS, deadline 2029-05-31): advisor approves the plan and schedule, a financial-aid reviewer approves the aid exception, and the twin then shows `cs-bs` via `academics.program_changed`. Open: agents are deterministic (no model; intent classification is Phase 6); the simulation is credit arithmetic until Phase 5; the demo policies and SAP policy are stand-ins; `student-health-agent` and `compliance-agent` have no definitions.

### Phase 5 — Simulation, prediction, intervention

- Define a shared `simulate(proposal, twin)` interface. Adapters:
  - Schedule: `schedule-optimizer` scenarios.
  - Aid: SAP and aid-eligibility impact.
  - Account: tuition and fee delta.
  - Academic: graduation-date projection from degree requirements.
- Extend `forecasting.js` into current → probable → desired state, plus an `Intervention` recommender that emits proposals (for example "open two sections"). Interventions go through Phases 1–2 like any other proposal.
- Add observation: when a proposal executes, record the expected vs actual outcome as events. Use that to tune ranking and thresholds. Changes to policy still require human approval.

**Exit:** the "students unlikely to graduate on time because sections are undersupplied" scenario produces a ranked, simulated, approvable proposal.

**Status:** done for the reference scenario. `packages/simulation` holds the term calendar (moved from `agent-runtime`), `forecastCohort` (current → probable → desired per student, with late-because-of-seats separated from late-for-other-reasons), `toDemandForecast` (checked against the optimizer's forecast contract), `createSimulator` with academic, schedule, aid, account and capacity adapters, `recommendInterventions`, and `createCalibration`. The twin folds `scheduling.sections_opened` into per-term added seats and drops them on reset. In `agent-runtime`, scheduling gained `open-sections`, student-success gained `capacity-watch`, and `requestCapacityReview`, `sectionsOpenedExecutor` and `observeCapacityOutcome` close the loop; `requestProgramChange` can now simulate before submitting. The demo cohort (30 students, 10 late) goes to one proposal with three ranked sections, a before/after simulation, a registrar approval, execution, and an observed outcome. Limits: the forecast is seat arithmetic over stated assumptions (seats repeat each term; students are served by deadline then id, a placeholder for real registration priority); the cohort and policies are fixtures; rooms, instructors and time conflicts are not checked, so the demand forecast is shaped for the optimizer but the optimizer is not yet called; calibration only re-ranks and a policy change is only suggested (`suggestPolicyReview`).

### Phase 6 — Intent-first experience

- Student: promote the AI ask panel and logmap-channels bar to a primary intent entry point, with the typed `Intent` behind it. Keep the question catalog and urgency ranking as the default home.
- Staff and institution: add an **approver and exception inbox** as the default landing view for advisor, registrar, financial aid, and admin personas. Module workspaces remain as drill-down.
- Show for each proposal: the plan, rationale, policy trace, simulated impact, and approve/modify/reject controls.
- Channels (SMS, voice) use the same `Intent` and `Proposal` objects. Approvals over SMS need step-up via `SMSAuth`.
- Track "screens avoided" as a product metric: tasks completed from intent or inbox vs a module screen.

**Exit:** each persona's top three tasks can be completed from the intent bar or the inbox.

**Status:** done for the demo. `packages/intent-experience` holds the intent interpreter (program change, status, inbox, capacity review, question hand-off), the approver desk (inbox, approve, reject, modify, run), a step-up stub for sms/voice decisions, the SMS/voice command gateway, the screens-avoided metric, and the HTML renderers. Staff and administrators now land on `#inbox` (`src/intent-inbox-view.js`) and the student portal's AI box submits through the same desk, so a student request appears in an approver's inbox via shared `localStorage`. A test per persona proves its three top tasks finish with no module screen. Open: modify only adjusts planning-input fields (the proposal service has no revise, so it declines the original and drafts a revision); step-up is not a real SMSAuth and sender identity is a weak factor; the screens-avoided baselines are estimates and nothing records `via: 'module'` yet; state is one browser's `localStorage`; fixtures run on a fixed demo clock. Landing on the inbox changed the opening portal's default route, so the smoke test now covers `#overview` and `#inbox` explicitly.

### Phase 7 — Backend and hardening

- Implement the `planned` API paths from the work-unit registry behind the same contracts. Replace localStorage persistence with server stores for events, audit, proposals, and policies.
- Enforce consent and data minimization when building AIRouter context. Only fields allowed by the current policy and consent scope are sent.
- Add policy authoring, versioning, and review workflow with simulation of a policy change against historical events.
- Security and compliance review (FERPA/HIPAA, retention, protected-record segregation) using the existing compliance reviewer agent.

**Status:** built as a pilot-grade backend, not production. `packages/platform-server` mounts all 126 registry paths (`/v1/<ns>/<resource>`) plus `/v1/platform/*`; run it with `npm run platform:serve`. Stores are files behind the existing `getItem`/`setItem` interface, in three directories (ledger, records, policy), with atomic 0600 writes and a lock so two processes cannot interleave an append. Auth is hashed dev bearer tokens (8-hour default) or an OIDC provider (`oidc.js`, checked with `npm run check:oidc`; provider groups map to platform roles through a role-map file); the actor, consent and requester always come from the token, the consent store, and the server. The 74 propose paths draft, policy-check and submit for approval (no execute endpoint). Read paths are served from domain handlers wired in `scripts/serve-platform.mjs`; a read with no handler still returns 501. Policy changes go draft → simulate against recorded proposals → submit → review by a non-author → publish with no backdating, with two reviewers for anything that could weaken a control. Policy thresholds on `payload` values no longer trust the client where a domain service can answer: a server facts provider (`server-facts.js`) reads the account and aid facts from the live read handlers and passes them to the policy check as `server.*`, so a policy can test the figure on record instead of the caller's payload. Proposals can be revised (`revise` replaces an open proposal, links both, and re-checks policy), and certificate conferral and revocation now require a registrar-approved proposal. AIRouter context is minimized at egress by an allowlist (`src/contracts/ai-context.js`): operational fields always, everything else by consent scope, and the task, hints, actions and question need their own `ai-context:guidance` consent. The platform egress route records a `platform.ai_routed` audit event that lists what was sent and under which consent scopes, never the text itself. The audit chain can be keyed: with `PLATFORM_AUDIT_HMAC_KEY` (at least 32 bytes) each entry is signed, and `/v1/platform/audit/verify` checks the chain and the signatures from storage. The automated FERPA/HIPAA review found 21 issues; the high and medium ones are fixed and tested. Open, and not fixed here: (1) The browser AIRouter client still reads a bundled `VITE_AIROUTER_API_TOKEN`, so the browser path is not a server-enforced boundary until it goes through the platform route. (2) No at-rest encryption. The audit key does not detect a rollback to the unsigned prefix of the log, or removal of its newest entries; that needs an external anchor. A key set after entries exist leaves those earlier entries unsigned. (3) Cross-subject staff access is role-wide with a required reason and an audit entry, not a relationship check; who owns the legitimate-educational-interest and treatment-relationship rule is undecided. (4) Server facts cover account and aid only; thresholds on other payload values (for example registration) are still client-supplied. (5) The dev authenticator stays available next to OIDC, and there is no token revocation. (6) Retention only reports, against proposed periods that are not an approved schedule, and never deletes. (7) Seeded policies send every propose to an approver. (8) Certificate document issuance is not yet proposal-gated, and the certificate-conferral unit has no mounted route, so it counts as not connected. The compliance review is automated and is not legal sign-off.

## 5. Reference vertical slice

Use one scenario to drive Phases 0–6 and prove the whole loop:

> Student: "I want to switch to computer science and still graduate by spring 2029."

1. Intent is captured with goal, constraint (spring 2029), and the student as subject.
2. Student Success agent hands off to Degree Audit (requirements and completed work), Registration/Scheduling (availability, A/B/C options), Financial Aid (SAP and award impact), and Student Accounts (tuition delta).
3. A proposal is assembled with citations to catalog and policy sources.
4. The policy decision point checks prerequisites, aid conditions, and the consent needed to share records. It marks "program change" as requiring advisor approval.
5. Simulation returns the projected graduation date, aid and tuition impact, and capacity risk.
6. The advisor sees the item in the approver inbox, approves or modifies it, and the owning services execute.
7. Events and audit entries are written, the twin updates, and the student is notified over a consented channel.
8. The outcome is observed and compared with the simulation.

Second slice, to prove the predictive loop: the undersupplied-section scenario in Phase 5.

## 6. Sequencing and dependencies

```mermaid
flowchart TD
  P0[Phase 0 contracts] --> P1[Phase 1 policy]
  P0 --> P3[Phase 3 events + twin]
  P1 --> P2[Phase 2 proposals + audit]
  P2 --> P4[Phase 4 agents]
  P3 --> P4
  P4 --> P5[Phase 5 simulation + prediction]
  P4 --> P6[Phase 6 intent-first UI]
  P2 --> P6
  P5 --> P7[Phase 7 backend + hardening]
  P6 --> P7
```

Phases 1 and 3 can proceed in parallel after Phase 0. Phase 6 inbox work can start once Phase 2 exists, using mock agents.

## 7. Risks and decisions

| Risk or decision | Mitigation |
| --- | --- |
| Over-building a generic engine before value is shown | Drive every phase from the reference slice. Migrate SAP first and add other policy kinds only when the slice needs them. |
| Policy engine choice (custom vs OPA/Cedar-style) | Start with a small JSON-condition evaluator that matches `sap.js` semantics. Keep the policy schema engine-neutral so it can be swapped. |
| Durable store technology | Decide before Phase 7. Keep the event and audit interfaces storage-agnostic until then. |
| LLM mis-classifies intent or fabricates steps | Proposals reference only registered work units. The validator and decision point reject unknown steps. Citations are required. |
| Privacy leakage through context building | Enforce the consent and minimum-context scope in the context builder (Phase 7). Add tests that restricted fields never reach AIRouter. |
| Cross-package coupling | Packages communicate through contracts and events only. Add an import-boundary test to `test/module-exports.test.js`. |
| Autonomy creep | Default effect for any new work unit is `recommend only`. Raising autonomy requires a reviewed policy change. |

## 8. Testing and acceptance

- Contract tests for each new schema and for the agent/work-unit validator.
- Policy tests: every policy kind has allow, deny, and require-approval cases, plus a regression run of the existing SAP tests.
- Lifecycle tests: legal and illegal proposal transitions, no execution without approval, and hash-chain integrity of the audit log.
- Twin tests: projections rebuild identically from the event log, and `asOf` queries are correct.
- Scenario test: the reference slice runs headless in `test/` (alongside `lifecycle-simulation.test.js`).
- UI checks: approver inbox rendering uses the existing escape and render-safety helpers in `packages/shared-ui`.

## 9. Open questions

1. Which persona is the primary approver for the first slice: advisor, registrar, or both with delegated limits?
2. Is the target a demo, a pilot with a real institution, or a production platform? This sets how early Phase 7 work starts.
3. Should agents be implemented in this repo or through AIRouter and GW MCP, with HigherEd keeping only contracts, policy, and execution?
4. What are the approval thresholds and consent rules the first institution needs (financial, grade changes, disclosures)?

## Prototype retirement decision — 2026-11-27 (5.2.3)

The owner agreed that `pilot-ui` may be archived only after **all current journeys work through the platform API, accessibility checks pass, and role-isolation checks pass**. The suite verification step 5.2.2 is the delivery gate; individual adapter merges, including 5.2.1, do not establish full parity.

The retirement date is the first verified delivery date after that gate passes, not the date of this decision. Until the evidence exists, the prototype stays frozen and available as the reference. Record the actual archive date and evidence in the PMO when the archive is carried out. No archive date is asserted today, and this decision removes no files or routes.

The parity review must cover the current journey inventory across all roles, approved server outcomes rather than local mutations, unavailable and denied states without seeded fallback, keyboard access and focus recovery, meaningful labels and error messages, and cross-role/subject isolation. The API-backed suite must preserve the useful journey before its prototype counterpart is retired.
