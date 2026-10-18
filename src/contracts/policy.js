/**
 * Machine-readable institutional policy.
 *
 * Policies are versioned, effective-dated data. This module defines and
 * validates the shape only; the decision point that evaluates policies
 * against a Proposal is a separate, later layer. Condition semantics match the
 * SAP policy in @highered/aid-eligibility (`source`, `operator`, `value`) so
 * SAP can migrate to this schema without changing behavior.
 */
export const POLICY_CONTRACT_VERSION = '2026-10-17.policy.v1'

export const POLICY_KINDS = Object.freeze([
  'eligibility', // prerequisite or requirement must hold
  'approval_threshold', // value above a limit needs a named approver
  'consent', // action needs a recorded consent scope
  'separation_of_duties', // a conflict between an approver and the request; evaluated against each approval
  'autonomy', // limits what AI may do, such as recommend-only
  'time_window', // action allowed only in a calendar window
])

export const POLICY_EFFECTS = Object.freeze([
  'allow',
  'deny',
  'require_approval',
  'require_consent',
  'recommend_only',
])

export const POLICY_OPERATORS = Object.freeze(['gte', 'lte', 'equals', 'in'])

/**
 * `conditions_met`: the effect applies when every condition holds (a trigger,
 * such as amount >= 50000). `conditions_unmet`: the conditions are a
 * requirement and the effect applies when they do not all hold (such as
 * gpa >= 2 for SAP). A requirement whose fact is missing counts as unmet.
 */
export const POLICY_TRIGGER_MODES = Object.freeze(['conditions_met', 'conditions_unmet'])

/**
 * Where a rule gets its force, strongest first. A change may not move a policy
 * to a weaker authority, and a guard policy needs at least `unit` authority.
 */
export const POLICY_AUTHORITIES = Object.freeze([
  'statute', // law or regulation
  'institution', // board or institution-wide policy
  'unit', // a school, office, or department
  'practice', // custom not written down elsewhere
])

/** What a policy declares it depends on, so a change can be traced to its dependents. */
export const POLICY_DEPENDENCY_TYPES = Object.freeze(['policy', 'work-unit', 'module', 'role', 'consent-scope', 'artifact'])

/** Overall decision for a proposal, strictest first. */
export const POLICY_OUTCOMES = Object.freeze(['deny', 'require_consent', 'recommend_only', 'require_approval', 'allow'])

const text = (value) => String(value ?? '').trim()
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const clone = (value) => JSON.parse(JSON.stringify(value))

export const createPolicy = ({
  id,
  title = '',
  kind,
  version = 1,
  effectiveFrom,
  effectiveUntil = null,
  appliesTo = {},
  appliesWhen = 'conditions_met',
  conditions = [],
  effect,
  approverRole = null,
  consentScope = null,
  explanation = '',
  authority = 'institution',
  objective = '',
  dependsOn = [],
} = {}) => ({
  schemaVersion: POLICY_CONTRACT_VERSION,
  id,
  title,
  kind,
  version,
  effectiveFrom,
  effectiveUntil,
  // appliesTo: { workUnitIds?: string[], moduleIds?: string[], roles?: string[], effects?: string[] }
  appliesTo: clone(appliesTo),
  appliesWhen,
  // condition: { source: { path: 'student.gpa' }, operator, value | valueFrom: { path } }
  conditions: clone(conditions),
  effect,
  approverRole,
  consentScope,
  explanation,
  // authority: one of POLICY_AUTHORITIES; objective: the harm prevented or purpose served
  authority,
  objective: text(objective),
  // dependsOn: [{ type: POLICY_DEPENDENCY_TYPES, id }]
  dependsOn: clone(dependsOn),
})

export const validatePolicy = (policy = {}) => {
  const errors = []
  const label = text(policy.id) || 'policy'
  if (policy.schemaVersion !== POLICY_CONTRACT_VERSION) errors.push(`${label}: unsupported policy version`)
  if (!text(policy.id)) errors.push('policy.id is required')
  if (!POLICY_KINDS.includes(policy.kind)) errors.push(`${label}: kind is invalid`)
  if (!POLICY_EFFECTS.includes(policy.effect)) errors.push(`${label}: effect is invalid`)
  if (!Number.isInteger(policy.version) || policy.version < 1) errors.push(`${label}: version must be a positive integer`)
  if (!text(policy.effectiveFrom)) errors.push(`${label}: effectiveFrom is required`)
  if (policy.effectiveUntil && policy.effectiveUntil < policy.effectiveFrom) errors.push(`${label}: effectiveUntil precedes effectiveFrom`)
  if (!isObject(policy.appliesTo)) errors.push(`${label}: appliesTo must be an object`)
  if (!POLICY_TRIGGER_MODES.includes(policy.appliesWhen)) errors.push(`${label}: appliesWhen is invalid`)
  if (!Array.isArray(policy.conditions)) errors.push(`${label}: conditions must be an array`)
  for (const condition of policy.conditions || []) {
    if (!isObject(condition.source) || !text(condition.source.path)) errors.push(`${label}: condition source.path is required`)
    if (!POLICY_OPERATORS.includes(condition.operator)) errors.push(`${label}: condition operator is invalid`)
    if (condition.valueFrom !== undefined) {
      if (!isObject(condition.valueFrom) || !text(condition.valueFrom.path)) errors.push(`${label}: condition valueFrom.path is required`)
    } else if (condition.operator === 'in' ? !Array.isArray(condition.value) : condition.value === undefined) {
      errors.push(`${label}: condition value is invalid`)
    }
  }
  if (policy.appliesWhen === 'conditions_unmet' && !policy.conditions?.length) errors.push(`${label}: a requirement policy needs at least one condition`)
  if (policy.effect === 'require_approval' && !text(policy.approverRole)) errors.push(`${label}: require_approval needs approverRole`)
  if (policy.effect === 'require_consent' && !text(policy.consentScope)) errors.push(`${label}: require_consent needs consentScope`)
  if (!text(policy.explanation)) errors.push(`${label}: explanation is required so decisions can be explained`)
  // Optional so policies published before these fields existed stay valid.
  if (policy.authority !== undefined && !POLICY_AUTHORITIES.includes(policy.authority)) errors.push(`${label}: authority is invalid`)
  if (policy.dependsOn !== undefined) {
    if (!Array.isArray(policy.dependsOn)) errors.push(`${label}: dependsOn must be an array`)
    else {
      for (const link of policy.dependsOn) {
        if (!isObject(link) || !POLICY_DEPENDENCY_TYPES.includes(link.type) || !text(link.id)) errors.push(`${label}: dependsOn entries need a valid type and id`)
      }
    }
  }
  return errors
}
