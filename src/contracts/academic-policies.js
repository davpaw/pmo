import { createPolicy, validatePolicy } from './policy.js'

/**
 * Approval policies for the academic family. They are data, so an office can
 * change who signs off without a code change, and stand in until the owning
 * offices publish their own. Thresholds that depend on a number (the dean's
 * escalation point, the catalog and scenario gates) are applied in the pilots
 * and the agents; the platform policy below always names one approver.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const ACADEMIC_POLICIES = Object.freeze([
  policy({
    id: 'programs.requirement-change-committee',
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
    title: 'The Scheduler owner accepts the handoff',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'scheduler',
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
