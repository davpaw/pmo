# Aid Eligibility Engine

This package scaffolds aid-eligibility decisioning for HigherEd using:

- BidMatch-style ordered active rules for deterministic policy evaluation
- Scheduler-style workflow orchestration for task windows, step transitions, and execution history

## Responsibilities

- Evaluate aid eligibility from contextual student and compliance signals
- Emit traceable eligibility decisions and rule-hit explanations
- Produce posting-readiness output for downstream disbursement and billing actions
- Route manual-review cases into the right queue

## Workflow model

- `AidEligibilityTask` with `available_from` / `available_until`
- Multi-step flow with branch transitions
- Execution records per step with status, trigger source, timestamps, output/error
