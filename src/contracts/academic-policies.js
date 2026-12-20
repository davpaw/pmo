import { LIFECYCLE_DECISION_UNITS } from './gw-mcp-work-units.js'
import { createPolicy, validatePolicy } from './policy.js'

/**
 * Versioned institutional policy data. Numeric gates and read-side exception
 * flags are evaluated by the shared decision point against trusted server facts.
 * A flag never authorizes a write; proposal approval remains a human decision.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const ACADEMIC_POLICIES = Object.freeze([
  ...LIFECYCLE_DECISION_UNITS.filter(unit => !unit.selfService && ['student-aid', 'registration'].includes(unit.moduleId)).map(unit => policy({
    id: `lifecycle.${unit.id}.approval`, title: `Independent approval: ${unit.label}`,
    kind: 'approval_threshold', effect: 'require_approval', approverRole: unit.role,
    appliesTo: { workUnitIds: [unit.id] }, objective: 'The owning office reviews the current record before a durable lifecycle change.',
    explanation: 'The requester and subject cannot approve their own change; execution rechecks the observed record revision.',
  })),

  policy({
    id: 'programs.requirement-change-committee',
    version: 2,
    conditions: [{"source": {"path": "server.programs.newlyRequired"}, "operator": "lt", "value": 10}],
    title: 'The curriculum committee approves requirement changes',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'curriculum-committee',
    appliesTo: { workUnitIds: ['highered.programs.requirement-change'] },
    objective: 'A program requirement changes only after a committee has seen how many students it affects.',
    explanation: 'A requirement change needs the curriculum committee, with its impact counts and the catalog release they were measured against.',
    dependsOn: [{ type: 'module', id: 'programs' }, { type: 'role', id: 'curriculum-committee' }],
  }),
  policy({
    id: 'programs.program-review-dean',
    title: 'The dean opens program reviews',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'dean',
    appliesTo: { workUnitIds: ['highered.programs.program-review'] },
    objective: 'A program review commits staff and time across a school, so the person accountable for the school decides.',
    explanation: 'Opening an accreditation or committee review needs the dean.',
    dependsOn: [{ type: 'module', id: 'programs' }, { type: 'role', id: 'dean' }],
  }),
  policy({
    id: 'academics.academic-plan-advisor',
    title: 'An advisor approves academic plans',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    appliesTo: { workUnitIds: ['highered.academics.academic-plan'] },
    objective: 'A change to a student’s degree plan is checked by the person who advises them.',
    explanation: 'Changing a student’s program or plan needs advisor approval.',
    dependsOn: [{ type: 'module', id: 'academics' }, { type: 'role', id: 'advisor' }],
  }),
  policy({
    id: 'registration.schedule-plan-advisor',
    title: 'An advisor approves schedule plans',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    appliesTo: { workUnitIds: ['highered.registration.schedule-plan'] },
    objective: 'A schedule that changes a student’s load or path is checked by their advisor.',
    explanation: 'Changing a student’s schedule plan needs advisor approval.',
    dependsOn: [{ type: 'module', id: 'registration' }, { type: 'role', id: 'advisor' }],
  }),
  policy({
    id: 'registration.override-request-advisor',
    title: 'An advisor reviews registration overrides',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    appliesTo: { workUnitIds: ['highered.registration.override-request'] },
    objective: 'A prerequisite or conflict override is a judgment about one student, so an advisor decides.',
    explanation: 'A registration override needs advisor review.',
    dependsOn: [{ type: 'module', id: 'registration' }, { type: 'role', id: 'advisor' }],
  }),
  policy({
    id: 'catalog.source-review-registrar',
    title: 'The registrar resolves catalog source conflicts',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.catalog.source-review'] },
    objective: 'Two sources disagree about a course; the registrar owns the record of which is right.',
    explanation: 'Resolving a duplicate or conflicting course definition needs the registrar.',
    dependsOn: [{ type: 'module', id: 'catalog' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
    id: 'catalog.release-publication-registrar',
    title: 'The registrar publishes catalog releases',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.catalog.release-publication'] },
    objective: 'A published catalog release is immutable and binds every student, so the registrar signs it.',
    explanation: 'Creating or publishing a catalog release needs the registrar, with open conflicts and course counts in front of them.',
    dependsOn: [{ type: 'module', id: 'catalog' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
    id: 'academics.policy-change-registrar',
    title: 'The registrar decides an academic policy change the Provost proposes',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.academics.policy-change'] },
    objective: 'The Provost governs the academic model and the registrar operates it, so a proposed rule change is the registrar’s to implement.',
    explanation: 'A policy change the Provost proposes needs the registrar’s decision before anything changes.',
    dependsOn: [{ type: 'module', id: 'academics' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
    id: 'schedule-optimizer.planning-input-registrar',
    title: 'The registrar reviews optimizer inputs',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.schedule-optimizer.planning-input'] },
    objective: 'The constraints given to the optimizer decide what it may propose.',
    explanation: 'Changes to scheduling inputs need the registrar.',
    dependsOn: [{ type: 'module', id: 'schedule-optimizer' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
    id: 'schedule-optimizer.scenario-approval-registrar',
    title: 'The registrar approves schedule scenarios',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.schedule-optimizer.scenario-approval'] },
    objective: 'A scenario sets rooms, times and seats for a term, so a person approves it before the Scheduler sees it.',
    explanation: 'A schedule scenario needs registrar approval.',
    dependsOn: [{ type: 'module', id: 'schedule-optimizer' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
    id: 'schedule-optimizer.scheduler-handoff-scheduler',
    version: 2,
    approverRoles: ["scheduler", "registrar"],
    title: 'The Scheduler owner accepts the handoff',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: null,
    appliesTo: { workUnitIds: ['highered.schedule-optimizer.scheduler-handoff'] },
    objective: 'The Scheduler system is owned by the scheduling office, which decides what it takes in.',
    explanation: 'A Scheduler handoff needs the scheduling office.',
    dependsOn: [{ type: 'module', id: 'schedule-optimizer' }, { type: 'role', id: 'scheduler' }],
  }),
  policy({
    id: 'records.record-correction-registrar',
    title: 'The registrar corrects academic records',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.records.record-correction'] },
    objective: 'A grade or legal name on the record changes only with the registrar’s sign-off.',
    explanation: 'A record correction needs the registrar, with the evidence the student supplied.',
    dependsOn: [{ type: 'module', id: 'records' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
    id: 'records.certificate-conferral-registrar',
    title: 'The registrar confers and revokes legal certificates',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.records.certificate-conferral'] },
    objective: 'A credential becomes official, or stops being official, only with the registrar’s sign-off.',
    explanation: 'Conferring or revoking a certificate needs the registrar.',
    dependsOn: [{ type: 'module', id: 'records' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
  "id": "programs.requirement-change-dean",
  "title": "The dean reviews changes affecting ten or more students",
  "kind": "approval_threshold",
  "effect": "require_approval",
  "appliesTo": {
    "workUnitIds": [
      "highered.programs.requirement-change"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.programs.newlyRequired"
      },
      "operator": "gte",
      "value": 10
    }
  ],
  "explanation": "The dean reviews changes affecting ten or more students.",
  "objective": "The dean reviews changes affecting ten or more students.",
  "approverRole": "dean"
}),
  policy({
  "id": "catalog.publication-gate",
  "title": "Catalog publication must meet the registrar’s conflict and course-drop limits",
  "kind": "eligibility",
  "effect": "deny",
  "appliesTo": {
    "workUnitIds": [
      "highered.catalog.release-publication"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.catalog.isDraft"
      },
      "operator": "equals",
      "value": true
    },
    {
      "source": {
        "path": "server.catalog.openConflicts"
      },
      "operator": "lte",
      "value": 0
    },
    {
      "source": {
        "path": "server.catalog.courseDropPct"
      },
      "operator": "lte",
      "value": 1
    }
  ],
  "explanation": "Catalog publication must meet the registrar’s conflict and course-drop limits.",
  "objective": "Catalog publication must meet the registrar’s conflict and course-drop limits.",
  "appliesWhen": "conditions_unmet"
}),
  policy({
  "id": "schedule-optimizer.scenario-gate",
  "title": "A scenario must have no hard violations and at most two percent unassigned sections",
  "kind": "eligibility",
  "effect": "deny",
  "appliesTo": {
    "workUnitIds": [
      "highered.schedule-optimizer.scenario-approval",
      "highered.schedule-optimizer.scheduler-handoff"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.schedule.hardViolations"
      },
      "operator": "lte",
      "value": 0
    },
    {
      "source": {
        "path": "server.schedule.unassignedPct"
      },
      "operator": "lte",
      "value": 2
    }
  ],
  "explanation": "A scenario must have no hard violations and at most two percent unassigned sections.",
  "objective": "A scenario must have no hard violations and at most two percent unassigned sections.",
  "appliesWhen": "conditions_unmet"
}),

])

/**
 * The demo stand-ins these policies replace. Keeping both would name the same
 * approver twice, so the platform seeds the demo set without them.
 */
export const SUPERSEDED_DEMO_POLICY_IDS = Object.freeze(['demo.program-change-advisor', 'demo.registrar-optimizer-input'])

export const ACADEMIC_POLICY_IDS = Object.freeze(ACADEMIC_POLICIES.map((item) => item.id))

export const validateAcademicPolicies = (policies = ACADEMIC_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}
