# Student Lifecycle State Machine

This specification translates the repo’s workflow-of-workflows model into a concrete state machine for the HigherEd student journey.

## 1. Lifecycle overview

The parent lifecycle is:

- `prospect`
- `applicant`
- `admitted`
- `enrolled`
- `matriculated`
- `registered`
- `active`
- `completed`

The repo’s product narrative describes a separate child workflow for each major stage, with simulation and activation gates before promotion. The key boundary is:

- Admissions results in an offer decision.
- Enrollment is distinct from registration.
- Registration starts only after matriculation and gate checks pass.

## 2. Child workflows and states

### 2.1 Recruiting / application workflow

`recruiting_workflow`

States:
- `prospect`
- `inquiry`
- `qualified_lead`
- `applied`
- `application_in_review`
- `admitted`
- `waitlisted`
- `denied`

Transitions:
- `prospect -> inquiry`
- `inquiry -> qualified_lead`
- `qualified_lead -> applied`
- `applied -> application_in_review`
- `application_in_review -> admitted | waitlisted | denied`

### 2.2 Enrollment / offer workflow

`enrollment_workflow`

States:
- `offer_extended`
- `offer_accepted`
- `offer_declined`
- `matriculation_required`
- `matriculation_ready`
- `matriculated`
- `enrollment_blocked`

Transitions:
- `offer_extended -> offer_accepted | offer_declined`
- `offer_accepted -> matriculation_required`
- `matriculation_required -> matriculation_ready | enrollment_blocked`
- `matriculation_ready -> matriculated`

### 2.3 Registration workflow

`registration_workflow`

States:
- `registration_not_started`
- `registration_draft`
- `ready_for_submission`
- `blocked_by_holds`
- `plan_selected`
- `submitted_to_enrollment`
- `waitlist_offer_pending`
- `waitlist_offer_accepted`
- `waitlist_offer_declined`
- `registration_active`
- `registration_failed`
- `status_published`

Transitions:
- `registration_not_started -> registration_draft`
- `registration_draft -> ready_for_submission | blocked_by_holds`
- `ready_for_submission -> plan_selected`
- `plan_selected -> submitted_to_enrollment | waitlist_offer_pending`
- `submitted_to_enrollment -> registration_active | registration_failed`
- `waitlist_offer_pending -> waitlist_offer_accepted | waitlist_offer_declined`
- `registration_active -> status_published`

## 3. Readiness gates

The repo expects automation and governance at each transition. Recommended gates are:

### Admissions gate
- application complete
- academic fit rules passed
- institutional capacity available
- approval required if exception path is used

### Enrollment gate
- offer accepted
- matriculation requirements met
- required fees or confirmations complete
- no blocking hold or unresolved exception

### Registration gate
- student is `matriculated`
- active holds are resolved or overridden
- schedule is rule-compliant
- alternative schedules exist if preferred options fail
- advisor or registrar approval exists where required

## 4. Fallback paths

The repo specifically expects the following fallback behavior:

- AI generates schedule alternatives A, B, C
- student edits plan and re-runs validation
- system retries with a fallback schedule if the preferred option fails
- advisor or registrar override for no compliant schedule
- waitlist branch with timed seat offer and accept/decline flow

Implement as workflow branches rather than exceptions to the main flow.

## 5. Hold, override, and exception model

All holds and exceptions should be shared across stages:

`hold` object:
- `holdId`
- `holdType`
- `severity`
- `owner`
- `isBlocking`
- `sourceWorkflow`
- `overrideAllowed`
- `overrideLevel`
- `exceptionReason`
- `reviewRequired`
- `expiresAt`
- `resolvedAt`

Transition states:
- `active`
- `review_in_progress`
- `exception_requested`
- `exception_approved`
- `resolved`
- `reinstated`

Allowed override ownership:
- student: self-service resolution or help request
- advisor: low-risk academic or scheduling exception
- registrar: policy, schedule, or calendar exception
- admin: high-impact or cross-policy exception

## 6. Explicit handoff between enrollment and registration

The important rule is:

`enrollment_workflow.matriculated` must be required before `registration_workflow` can become active.

That prevents the current ambiguity where registration is still treated like an enrollment queue item instead of a separate child workflow.

### Recommended transfer:

- `offer_accepted` -> `matriculation_required`
- `matriculation_ready` -> `matriculated`
- `matriculated` -> `registration_not_started`
- `registration_draft` -> `ready_for_submission`
- `ready_for_submission` -> `registration_active` -> `status_published`

## 7. Final architecture recommendation

Use a shared parent lifecycle plus independent child workflows for:

1. admissions
2. enrollment
3. registration
4. hold/override resolution

This matches the repo’s design intent and keeps state ownership and approvals clear.
