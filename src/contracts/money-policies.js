import { createPolicy, validatePolicy } from './policy.js'

/**
 * Approval policies for the money family. They are data, so an office can
 * change who signs off without a code change, and stand in until the owning
 * offices publish their own. Paying a bill, uploading a document and accepting
 * or reducing a loan are the student's own decisions and need no approver.
 * Numeric limits (plan terms, eligibility thresholds) are applied in the pilot
 * and the services; the platform policy below always names one approver.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const MONEY_POLICIES = Object.freeze([
  policy({
    id: 'finances.payment-plan-accounts',
    title: 'Student accounts approves payment plans',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'student-accounts',
    appliesTo: { workUnitIds: ['highered.finances.payment-plan'] },
    objective: 'A payment plan defers money the institution is owed, so the office that collects it decides.',
    explanation: 'Setting up or changing a payment plan needs student accounts.',
    dependsOn: [{ type: 'module', id: 'finances' }, { type: 'role', id: 'student-accounts' }],
  }),
  policy({
    id: 'student-aid.aid-appeal-reviewer',
    title: 'A financial-aid reviewer decides aid appeals',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.student-aid.aid-appeal'] },
    objective: 'An appeal or a change in circumstances can change an award, so a person who knows aid rules decides.',
    explanation: 'An aid appeal needs a financial-aid reviewer, with the circumstances the student reported.',
    dependsOn: [{ type: 'module', id: 'student-aid' }, { type: 'role', id: 'financial_aid_reviewer' }],
  }),
  policy({
    id: 'aid-eligibility.exception-review-reviewer',
    title: 'A financial-aid reviewer decides eligibility exceptions',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.aid-eligibility.exception-review'] },
    objective: 'A SAP appeal or eligibility review is a judgment about one student and is never decided by a rule alone.',
    explanation: 'An eligibility exception needs a financial-aid reviewer.',
    dependsOn: [{ type: 'module', id: 'aid-eligibility' }, { type: 'role', id: 'financial_aid_reviewer' }],
  }),
  policy({
    id: 'aid-eligibility.rule-simulation-director',
    title: 'The financial aid director approves eligibility rule changes',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'aid-director',
    appliesTo: { workUnitIds: ['highered.aid-eligibility.rule-simulation'] },
    objective: 'A new threshold changes who keeps aid, so it takes effect only after the director has seen how many students it moves.',
    explanation: 'A new or changed eligibility rule needs the financial aid director, with the modeled effect.',
    dependsOn: [{ type: 'module', id: 'aid-eligibility' }, { type: 'role', id: 'aid-director' }],
  }),
])

/**
 * The demo stand-in these policies replace. Keeping both would name the same
 * approver twice, so the platform seeds the demo set without it.
 */
export const MONEY_SUPERSEDED_DEMO_POLICY_IDS = Object.freeze(['demo.aid-review'])

export const MONEY_POLICY_IDS = Object.freeze(MONEY_POLICIES.map((item) => item.id))

export const validateMoneyPolicies = (policies = MONEY_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}

/** GPA and pace are policy data, shared by the SAP service and platform seeding. */
export const DEFAULT_SAP_THRESHOLDS = Object.freeze({ minGpa: 2.0, minPace: 67 })
export const resolveSapThresholds = (input = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => !['minGpa', 'minPace'].includes(key))) throw new TypeError('SAP thresholds must contain only minGpa and minPace.')
  const rule = { ...DEFAULT_SAP_THRESHOLDS, ...input }
  if (!Number.isFinite(rule.minGpa) || rule.minGpa < 0 || rule.minGpa > 4 || !Number.isFinite(rule.minPace) || rule.minPace < 0 || rule.minPace > 100) throw new TypeError('SAP GPA must be from 0 to 4 and pace from 0 to 100.')
  return Object.freeze(rule)
}

/** Use server-held standing, never a GPA or pace supplied by a proposal's author. */
export const createInstitutionSapPolicies = (input = {}) => {
  const rule = resolveSapThresholds(input)
  return [
    ['gpa', 'gpa', rule.minGpa], ['pace', 'pace', rule.minPace],
  ].map(([id, metric, value]) => policy({
    id: `institution.sap.${id}`, title: `Institution SAP ${id} requirement`,
    kind: 'eligibility', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.student-aid.aid-appeal', 'highered.aid-eligibility.exception-review'] },
    appliesWhen: 'conditions_unmet',
    conditions: [{ source: { path: `server.sap.${metric}` }, operator: 'gte', value }],
    objective: 'Standing below institution SAP thresholds or missing standing requires financial aid review.',
    explanation: 'The institution SAP requirement is not met or standing is unavailable; a financial-aid reviewer must decide.',
  }))
}
