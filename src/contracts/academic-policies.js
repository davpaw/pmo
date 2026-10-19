import { createPolicy, validatePolicy } from './policy.js'

/**
 * Approval policies for the programs module. They are data, so an office can
 * change who signs off without a code change, and stand in until the owning
 * offices publish their own. The dean's escalation point (a larger change goes
 * to the dean instead of the committee) is applied in the pilot and the agent;
 * the platform policy below always names the committee.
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
])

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
