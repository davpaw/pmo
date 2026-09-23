# Advanced Schedule Optimizer Plan

**Status:** proposed implementation roadmap  
**Decision:** retain the current validated planning input and approval-gated Scheduler handoff as the stable boundary; add stronger optimization and forecasting engines behind it.

## Goal

Improve schedule quality at institutional scale without changing governance:

1. A global optimizer finds the best feasible schedule across all offerings, rather than selecting a locally best assignment one offering at a time.
2. Demand models supply calibrated enrollment ranges and uncertainty to that optimizer.
3. A human still approves every scenario before Scheduler and Registrar review. No model may publish sections, reserve rooms, or enroll students.

## Stable contract

The following [schedule-optimizer contract](../packages/schedule-optimizer/src/schedule-optimizer.js) remains the integration boundary:

- Inputs: immutable source snapshots, catalog release, term, scope, offerings, rooms, slots, instructors, hard limits, objective weights, and optional demand forecast.
- Outputs: proposed scenarios; section assignments; unassigned explanations; metrics; source/catalog/forecast provenance; low/expected/high simulations; approval audit; review-only Scheduler handoff.
- Required rules: room and instructor availability, capacity and size limits, permitted room/building types, no double booking, cohort conflict prevention, optional minimum margin, and explicit approval.

New engines must return this shape and carry a solver/model identifier and version. The current `highered-constraint-heuristic@1.0.0` remains the safe fallback.

## Phase 1 — Global CP-SAT optimizer

**Outcome:** globally optimize all candidate offerings together using a mixed hard-constraint and weighted-objective model.

### Formulation

Use binary decision variables for each feasible offering × room × slot × instructor assignment. Optional variables represent opened sections and planned capacity where multi-section offerings are supported.

Hard constraints:

- Exactly zero or one assignment per candidate section; must-offer rules require one or an explicitly reported infeasibility.
- A room, instructor, and student cohort may not be assigned overlapping meetings.
- Room capacity, room type, building type, campus, availability, instructor load, and meeting-pattern constraints are satisfied.
- Capacity stays within configured class-size bounds and policy caps.
- Program sequencing, linked lecture/lab relationships, accreditation constraints, accessibility requirements, and configured financial floors are enforced where supplied.

Weighted objectives (scenario-specific):

- Serve forecast demand and reduce unmet demand.
- Maximize fill and resource efficiency.
- Improve contribution margin within institutional policy.
- Preserve student choice, time-pattern diversity, and program progression.
- Minimize undesirable patterns such as excessive room changes, fragmented instructor schedules, or late changes from a baseline.

### Deliverables

- `CpSatScheduleSolver` adapter implementing the current planning input/output contract.
- Feasibility preprocessor that removes impossible assignment combinations and identifies the blocking rule.
- Configurable solver budgets, deterministic seed, timeout behavior, and best-known feasible solution return.
- Infeasibility diagnostics: unsatisfied must-offers, binding resource constraints, and recommended relaxation choices for human review.
- Benchmark fixtures covering major, minor, elective, lab, school, campus, and institution scopes.

### Acceptance criteria

- Every returned assignment satisfies the existing hard-constraint tests.
- For benchmark data, the CP-SAT objective equals or improves the heuristic baseline under the same weights.
- Solver timeout returns a labeled feasible incumbent or a structured infeasibility result—never an unlabeled partial schedule.
- Results are reproducible for the same snapshot, engine version, seed, and configuration.

## Phase 2 — Demand forecasting platform

**Outcome:** replace hand-entered forecasts with governed, calibrated model predictions while keeping forecasting optional.

### Inputs and features

Use only approved, purpose-limited institutional signals, such as historical enrollment and waitlists, catalog/program changes, declared interests, aggregate degree-progress gaps, term calendar, modality, and prior section performance. The existing [forecast validation](../packages/schedule-optimizer/src/forecasting.js) continues to reject protected-trait features.

Forecast records must include model ID/version, data-as-of timestamp, training-data version, feature-source inventory, predicted demand, lower/upper interval, confidence/calibration result, and segment/scope identifiers.

### Model approach

Start with transparent baselines (seasonal historical enrollment and regularized regression/gradient boosting); evaluate hierarchical or time-series models only where they beat baselines. Forecast at course/section candidate level and reconcile upward to program, school, campus, and institutional totals as appropriate.

### Deliverables

- Versioned feature and training-data snapshots with retention policies.
- Offline training and back-test pipeline by term, course type, modality, and scope.
- Model registry with approval status, performance metrics, calibration, drift monitoring, and rollback target.
- Forecast service/adapter that emits the existing `demandForecast` payload.
- Human override workflow with rationale and comparison to model output.

### Acceptance criteria

- Back-testing reports error, interval coverage, and bias diagnostics by meaningful operational segments.
- No protected or prohibited attributes enter training, inference, or model explanations.
- Forecasts that fail freshness, calibration, or drift thresholds fall back to the last approved forecast or explicit planning assumptions.
- Operators can reproduce any forecast from its versioned training/data/feature lineage.

## Phase 3 — Scenario evaluation and decision support

**Outcome:** planners can choose among transparent trade-offs rather than receive one opaque answer.

- Run access, balanced, margin, and institution-configured scenarios through the global solver.
- Simulate low/expected/high demand, waitlist spillover, instructor absence, room outage, and policy changes without mutating live schedules.
- Show demand served, required-course coverage, unassigned offerings, fill rate, margin, room utilization, instructor load, and student-impact metrics.
- Compare against the prior published schedule and explain why assignments changed.
- Store only approved scenarios as Scheduler-review drafts; retain rejected and superseded scenarios for audit.

## Phase 4 — Operations integration and rollout

**Outcome:** integrate incrementally without handing operational control to the optimizer.

1. **Shadow mode:** generate scenarios against past and upcoming terms; compare with registrar plans, but do not hand off.
2. **Planner-assisted mode:** approved plans create Scheduler review drafts; Scheduler/Registrar validate and publish.
3. **Controlled expansion:** increase scope from a single program or campus to institution-wide planning after accuracy, usability, and operational acceptance criteria are met.

Integrations should read versioned catalog releases, room/facilities inventory, instructor availability/workload, program and degree-audit metadata, and registration demand. Scheduler remains the source of truth for actual sections and publication state.

## Governance and safeguards

- Treat forecasting as decision support, not autonomous decision-making.
- Require role-based authorization and named approval for policy changes, forecast adoption, scenario approval, and Scheduler handoff.
- Audit inputs, engine/model versions, objectives, constraint relaxations, scenario changes, approval, and publication outcome.
- Keep student-level data minimized, access-controlled, and separated from scheduling outputs; use aggregate signals whenever possible.
- Never silently relax hard constraints. Present permitted relaxations as explicit, auditable human choices.
- Establish term-level rollback: retain the prior schedule and the engine/model versions necessary to reproduce an approved recommendation.

## Technical milestones

| Milestone | Evidence of completion |
| --- | --- |
| Contract lock | Contract tests run against heuristic and CP-SAT adapters. |
| CP-SAT prototype | Feasible benchmark schedules plus objective comparison and infeasibility diagnostics. |
| Forecast baseline | Versioned back-test, calibration report, and approved forecast payloads. |
| Shadow term | Registrar comparison report, exception review, and no autonomous publication. |
| Assisted production | Approved draft handoffs with full audit and rollback exercise. |
| Scale decision | Measured quality, runtime, fairness/privacy, and operator-acceptance review. |

## Explicit non-goals

- Autonomous schedule publication, registration, room booking, or staff assignment.
- Using protected traits or opaque features for forecast/optimization decisions.
- Replacing catalog, degree audit, facilities, HR, Scheduler, or SIS systems of record.
- Treating an optimization score as a substitute for academic, accessibility, labor, accreditation, or Registrar judgment.
