export const aidEligibilityPackage = {
  name: '@highered/aid-eligibility',
  scope: 'institution',
  title: 'Aid eligibility engine',
  approach: {
    rules: 'ordered-active-rules',
    workflow: 'scheduler-style-step-orchestration',
  },
}

export const aidEligibilityWorkflowScaffold = {
  taskType: 'AidEligibilityTask',
  availabilityWindow: {
    available_from: 'ISO-8601 datetime',
    available_until: 'ISO-8601 datetime',
  },
  steps: [
    'context_intake',
    'rule_evaluation',
    'decision_write',
    'posting_readiness',
    'queue_routing',
  ],
  executionRecord: {
    status: 'pending|running|completed|failed|skipped',
    triggerSource: 'schedule|manual|test',
    startedAt: 'ISO-8601 datetime',
    finishedAt: 'ISO-8601 datetime',
    output: {},
    error: null,
  },
}
