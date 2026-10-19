export const aidEligibilityPackage = {
  name: '@highered/aid-eligibility',
  scope: 'institution',
  title: 'Aid eligibility engine',
  approach: {
    rules: 'ordered-active-rules',
    workflow: 'scheduler-style-step-orchestration',
  },
}

export * from './sap.js'
export * from './sap-policies.js'

export const financialAidModule = {
  name: '@highered/aid-eligibility',
  scope: 'institution',
  title: 'Aid eligibility engine',
  summary: 'Institutional Methodology-led financial aid eligibility with FAFSA and comparable federal sources treated as external provider data feeds.',
  needsAssessmentModel: 'institutional_methodology',
  externalProviders: ['FAFSA', 'CSS Profile', 'custom_financial_aid_provider'],
  aidTracks: [
    {
      track: 'traditional_student',
      label: 'Traditional student track',
      fundingPattern: 'term_based_credit_hours',
      reviewCadence: 'semester_or_term',
      decisionInputs: ['enrollment_load', 'cost_of_attendance', 'family_contribution', 'institutional_need', 'satisfactory_progress'],
      notes: 'Traditional students usually have aid reviewed against full-term enrollment, credit-hour load, and campus-based award timing.'
    },
    {
      track: 'cbe',
      label: 'Competency-based education track',
      fundingPattern: 'competency_or_module_progress',
      reviewCadence: 'milestone_or_module',
      decisionInputs: ['competency_mastery', 'modular_completion', 'completion_velocity', 'time_to_completion', 'institutional_need'],
      notes: 'CBE students require aid decisions tied to mastery progression, module completion, and pace-to-completion rather than a purely fixed term credit load.'
    }
  ],
  ruleGroups: ['institutional_need', 'federal_eligibility', 'residency', 'enrollment_load', 'verification', 'manual_review'],
  workflow: {
    label: 'Aid eligibility workflow',
    stages: ['context_intake', 'rule_evaluation', 'decision_write', 'posting_readiness', 'queue_routing'],
    readinessRequirements: [
      'Student context must include SAP status, enrollment load or competency progress, residency, verification state, and institution-specific financial need inputs.',
      'Eligibility decisions must preserve rule trace metadata for each outcome and exception.',
      'Posting readiness is only true when required conditions and manual-review exceptions are resolved or explicitly routed.'
    ],
    exceptionPaths: [
      'Manual review for incomplete verification or weak decision confidence.',
      'Hold routing when federal flags, over-award risk, or policy exceptions surface.',
      'Queue assignment for advisor or finance review before posting or disbursement.'
    ],
    owner: 'Financial aid operations',
    handoffFrom: 'Student application or admissions state',
    handoffTo: 'Finance operations or student aid',
  },
  policies: [
    'Institutional Methodology is the default internal needs model for this implementation so award decisions can remain explainable and institution-specific.',
    'Traditional student aid should favor credit-hour and term-based assumptions while the CBE path should evaluate milestones and mastery progress instead of only fixed-term credit load.',
    'FAFSA and similar provider outputs are imported as external inputs rather than serving as the primary internal logic model.',
    'Posting readiness must be a separate decision state from eligibility itself so downstream operations can review exceptions safely.',
    'Manual review and policy exceptions should preserve student context and escalate to the correct queue without mutating the source record.',
    'SAP evaluation consumes a versioned academic-progress snapshot and institution-configured thresholds; it is not itself an aid eligibility, award, or disbursement decision.'
  ],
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

export default financialAidModule

export * from './service.js'
export * from './published.js'
