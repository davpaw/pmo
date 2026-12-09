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
  'flag', // classify a read-side exception; never grants or withholds execution authority
])

export const POLICY_OPERATORS = Object.freeze(['gte', 'lte', 'gt', 'lt', 'equals', 'not_equals', 'in'])
export const POLICY_SYMBOLIC_OPERATORS = Object.freeze(['always', 'never', '>', '<', '=', '<>', 'IN', 'AND', 'OR', 'NOT'])
export const POLICY_LOGIC_OPERATORS = Object.freeze(['AND', 'OR', 'NOT'])

const OPERATOR_ALIASES = Object.freeze({
  '>': 'gt',
  '<': 'lt',
  '=': 'equals',
  '<>': 'not_equals',
  IN: 'in',
  and: 'AND',
  or: 'OR',
  not: 'NOT',
})
const LEAF_OPERATORS = Object.freeze(['gte', 'lte', 'gt', 'lt', 'equals', 'not_equals', 'in', 'always', 'never'])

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
const safePath = (value) => typeof value === 'string' && value.split('.').every((part) => part && !['__proto__', 'prototype', 'constructor'].includes(part))
const normalizedOp = (value) => {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  if (!raw) return ''
  if (POLICY_LOGIC_OPERATORS.includes(raw.toUpperCase())) return raw.toUpperCase()
  return OPERATOR_ALIASES[raw] || OPERATOR_ALIASES[raw.toUpperCase()] || raw.toLowerCase()
}
const arraysOverlap = (a = [], b = []) => {
  if (!Array.isArray(a) || !Array.isArray(b)) return true
  if (!a.length || !b.length) return true
  const set = new Set(a)
  return b.some((item) => set.has(item))
}

const validateConditionNode = (node, label, errors, path = 'condition') => {
  if (!isObject(node)) { errors.push(`${label}: ${path} must be an object`); return }
  const operator = normalizedOp(node.operator)
  if (!operator) { errors.push(`${label}: ${path} operator is required`); return }
  if (POLICY_LOGIC_OPERATORS.includes(operator)) {
    if (operator === 'NOT') {
      if (!isObject(node.condition)) errors.push(`${label}: ${path}.condition is required for NOT`)
      else validateConditionNode(node.condition, label, errors, `${path}.condition`)
      return
    }
    if (!Array.isArray(node.conditions) || node.conditions.length === 0) {
      errors.push(`${label}: ${path}.conditions must be a non-empty array for ${operator}`)
      return
    }
    node.conditions.forEach((child, index) => validateConditionNode(child, label, errors, `${path}.conditions[${index}]`))
    return
  }
  if (!LEAF_OPERATORS.includes(operator)) {
    errors.push(`${label}: ${path} operator is invalid`)
    return
  }
  if (operator === 'always' || operator === 'never') return
  if (!isObject(node.source) || !safePath(node.source.path)) errors.push(`${label}: ${path} source.path is required`)
  if (['gte', 'lte', 'gt', 'lt'].includes(operator) && node.valueFrom === undefined && (typeof node.value !== 'number' || !Number.isFinite(node.value))) {
    errors.push(`${label}: ${path} numeric conditions require a finite numeric bound`)
  }
  if (node.valueFrom !== undefined) {
    if (!isObject(node.valueFrom) || !safePath(node.valueFrom.path)) errors.push(`${label}: ${path} valueFrom.path is required`)
  } else if (operator === 'in' ? !Array.isArray(node.value) : node.value === undefined) {
    errors.push(`${label}: ${path} value is invalid`)
  }
}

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
  approverRoles = undefined,
  consentScope = null,
  explanation = '',
  authority = 'institution',
  objective = '',
  dependsOn = [],
  metadata = undefined,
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
  ...(approverRoles === undefined ? {} : { approverRoles: clone(approverRoles) }),
  consentScope,
  explanation,
  // authority: one of POLICY_AUTHORITIES; objective: the harm prevented or purpose served
  authority,
  objective: text(objective),
  // dependsOn: [{ type: POLICY_DEPENDENCY_TYPES, id }]
  dependsOn: clone(dependsOn),
  ...(metadata === undefined ? {} : { metadata: clone(metadata) }),
})

export const validatePolicy = (policy = {}) => {
  if (!isObject(policy)) return ['policy must be an object']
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
  for (const [index, condition] of (Array.isArray(policy.conditions) ? policy.conditions : []).entries()) {
    validateConditionNode(condition, label, errors, `conditions[${index}]`)
  }
  if (policy.appliesWhen === 'conditions_unmet' && !policy.conditions?.length) errors.push(`${label}: a requirement policy needs at least one condition`)
  if (policy.approverRoles !== undefined) {
    if (!Array.isArray(policy.approverRoles) || !policy.approverRoles.length || policy.approverRoles.length > 10 || policy.approverRoles.some((role) => typeof role !== 'string' || !role.trim()) || new Set(policy.approverRoles).size !== policy.approverRoles.length) errors.push(`${label}: approverRoles must name one to ten distinct roles`)
    if (text(policy.approverRole)) errors.push(`${label}: use approverRole or approverRoles, never both`)
    if (policy.effect !== 'require_approval') errors.push(`${label}: approverRoles belongs only to require_approval`)
  }
  if (policy.effect === 'require_approval' && !text(policy.approverRole) && !policy.approverRoles?.length) errors.push(`${label}: require_approval needs approverRole or approverRoles`)
  if (policy.effect === 'flag' && !(policy.appliesTo?.effects?.length === 1 && policy.appliesTo.effects[0] === 'read')) errors.push(`${label}: flag policies must explicitly apply only to reads`)
  if (policy.effect === 'require_consent' && !text(policy.consentScope)) errors.push(`${label}: require_consent needs consentScope`)
  if (!text(policy.explanation)) errors.push(`${label}: explanation is required so decisions can be explained`)
  if (policy.metadata !== undefined) errors.push(...validatePolicyMetadata(policy.metadata).map((message) => `${label}: ${message}`))
  if (policy.authority === 'institution' && policy.metadata && policy.metadata.includeDescendants !== true) {
    errors.push(`${label}: institution authority policies must set metadata.includeDescendants=true so subordinate organizations inherit them`)
  }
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

export const findPolicyConflicts = (policies = []) => {
  const rows = Array.isArray(policies) ? policies.filter(isObject) : []
  const conflicts = []
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]
      const b = rows[j]
      if (a.id === b.id) continue
      if ((a.metadata?.institutionId || '') !== (b.metadata?.institutionId || '')) continue
      if (!arraysOverlap(a.metadata?.organizationIds, b.metadata?.organizationIds)) continue
      if (!arraysOverlap(a.metadata?.workspaceIds, b.metadata?.workspaceIds)) continue
      if (!arraysOverlap(a.metadata?.moduleIds, b.metadata?.moduleIds)) continue
      if (!arraysOverlap(a.appliesTo?.workUnitIds, b.appliesTo?.workUnitIds)) continue
      const sameTrigger = (a.appliesWhen || 'conditions_met') === (b.appliesWhen || 'conditions_met')
      const sameLogic = JSON.stringify(a.conditions || []) === JSON.stringify(b.conditions || [])
      const contradictory = (a.effect === 'allow' && b.effect === 'deny') || (a.effect === 'deny' && b.effect === 'allow')
      if (sameTrigger && sameLogic && contradictory) {
        conflicts.push({
          policyIds: [a.id, b.id],
          reason: 'conflicting outcomes in shared workflow scope',
        })
      }
    }
  }
  return conflicts
}

export const POLICY_METADATA_VERSION = '2026-12-04.policy-inventory.v1'
export const POLICY_TAXONOMY = Object.freeze({
  categories: Object.freeze(['security', 'privacy', 'internal', 'business-rules', 'academic', 'finance', 'hr', 'research', 'accessibility', 'retention', 'acceptable-use', 'other']),
  frameworks: Object.freeze(['ferpa', 'gdpr', 'hipaa', 'other']),
  durations: Object.freeze(['ongoing', 'temporary', 'emergency', 'seasonal']),
})
const identifier = (value) => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(value)
const identifiers = (value) => Array.isArray(value) && value.length <= 200 && value.every(identifier) && new Set(value).size === value.length
const instant = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T.*(Z|[+-]\d{2}:\d{2}))?$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value.slice(0,10)).toISOString().slice(0,10) === value.slice(0,10)

/** Optional on legacy policies; versioned independently of executable condition semantics. */
export const validatePolicyMetadata = (value) => {
  if (!isObject(value)) return ['metadata must be an object']
  const errors = []
  if (value.schemaVersion !== POLICY_METADATA_VERSION) errors.push('metadata schemaVersion is invalid')
  for (const key of ['institutionId', 'ownerId']) if (!identifier(value[key])) errors.push(`metadata ${key} is required`)
  for (const key of ['organizationIds', 'workspaceIds', 'moduleIds', 'categories', 'frameworks', 'jurisdictions', 'roles', 'populations', 'dataClasses']) {
    if (!identifiers(value[key])) errors.push(`metadata ${key} must contain distinct identifiers`)
  }
  if (!value.organizationIds?.length) errors.push('metadata organizationIds needs an organizational scope')
  if (typeof value.includeDescendants !== 'boolean') errors.push('metadata includeDescendants must be boolean')
  if (!POLICY_TAXONOMY.durations.includes(value.duration)) errors.push('metadata duration is invalid')
  if (!['unmapped', 'partial', 'mapped'].includes(value.enforcement)) errors.push('metadata enforcement is invalid')
  if (!instant(value.reviewBy)) errors.push('metadata reviewBy must be a real ISO date')
  try { new Intl.DateTimeFormat('en', { timeZone: value.timezone }); if (!value.timezone) throw new Error() } catch { errors.push('metadata timezone must name an IANA timezone') }
  if (!Array.isArray(value.sources) || !value.sources.length || value.sources.some((source) => !isObject(source) || !identifier(source.id) || !text(source.reference) || !text(source.section) || !identifier(source.approvedBy))) errors.push('metadata sources need id, reference, section and approvedBy')
  if (!['accumulate', 'refine', 'override'].includes(value.relationship?.mode)) errors.push('metadata relationship mode is invalid')
  if (value.relationship?.mode !== 'accumulate' && !identifier(value.relationship?.parentPolicyId)) errors.push('metadata refinement/override needs a parent policy')
  if (typeof value.allowOverride !== 'boolean') errors.push('metadata allowOverride must be boolean')
  return errors
}

export const validatePolicyRequirement = (value) => {
  if (!isObject(value)) return ['requirement must be an object']
  const errors = []
  for (const key of ['id', 'institutionId', 'ownerId', 'approvedBy']) if (!identifier(value[key])) errors.push(`requirement ${key} is required`)
  for (const key of ['organizationIds', 'workspaceIds', 'moduleIds', 'policyIds', 'testIds']) if (!identifiers(value[key])) errors.push(`requirement ${key} must contain distinct identifiers`)
  for (const key of ['roles', 'populations', 'dataClasses', 'jurisdictions']) if (value[key] !== undefined && !identifiers(value[key])) errors.push(`requirement ${key} must contain distinct identifiers`)
  if (!text(value.obligation) || !text(value.sourceReference)) errors.push('requirement obligation and sourceReference are required')
  if (!POLICY_OUTCOMES.includes(value.expectedOutcome)) errors.push('requirement expectedOutcome is invalid')
  if (!instant(value.approvedAt)) errors.push('requirement approvedAt must be a real ISO date')
  return errors
}
