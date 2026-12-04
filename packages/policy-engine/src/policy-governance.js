import { POLICY_AUTHORITIES, validatePolicyMetadata } from '../../../src/contracts/policy.js'

const id = (value) => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(value)
const day = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value)) && /^\d{4}-\d{2}-\d{2}/.test(value) && new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10)
const protectedRule = (policy) => ['consent', 'separation_of_duties'].includes(policy?.kind) || policy?.effect === 'deny' || policy?.authority === 'statute'

/** Authoring-only checks; old published versions remain explainable without a rewrite. */
export const policyGovernanceErrors = (policy, parent = null) => {
  const m = policy?.metadata
  if (!m) return []
  const errors = validatePolicyMetadata(m)
  if (errors.length) return errors
  if (!String(policy.objective || '').trim()) errors.push('A scoped policy needs an objective.')
  if (m.enforcement !== 'unmapped') {
    if (!Array.isArray(m.ruleMappings) || !m.ruleMappings.length || m.ruleMappings.some((r) => r?.ruleId !== policy.id || !m.sources.some((s) => s.id === r.sourceId) || !Array.isArray(r.testIds) || !r.testIds.length || !r.testIds.every(id) || new Set(r.testIds).size !== r.testIds.length)) errors.push('Mapped rules need approved source ids and expected test ids.')
  }
  if (['temporary', 'emergency', 'seasonal'].includes(m.duration) && (!day(policy.effectiveUntil) || !String(m.expiryPlan || '').trim())) errors.push('A temporary policy needs a real end date and an expiry plan.')
  if (m.relationship.mode !== 'accumulate') {
    if (!parent?.metadata || parent.id === policy.id || parent.metadata.institutionId !== m.institutionId) errors.push('The parent policy must exist in the same institution.')
    else {
      if (Date.parse(policy.effectiveFrom) < Date.parse(parent.effectiveFrom) || (parent.effectiveUntil && (!policy.effectiveUntil || Date.parse(policy.effectiveUntil) > Date.parse(parent.effectiveUntil)))) errors.push('A local relationship must stay within its parent effective window.')
      if (POLICY_AUTHORITIES.indexOf(policy.authority) > POLICY_AUTHORITIES.indexOf(parent.authority)) errors.push('A local relationship cannot weaken parent authority.')
      if (m.relationship.mode === 'override' && (!parent.metadata.allowOverride || protectedRule(parent))) errors.push('The parent safeguard cannot be overridden.')
    }
  }
  if (m.exception) {
    const e = m.exception
    if (m.relationship.mode !== 'override' || e.parentPolicyId !== m.relationship.parentPolicyId || !String(e.rationale || '').trim() || !String(e.compensatingControls || '').trim() || !POLICY_AUTHORITIES.includes(e.authority) || e.authority !== policy.authority) errors.push('An exception needs a permitted parent, rationale, authority and compensating controls.')
    if (!day(e.startsAt) || !day(e.expiresAt) || Date.parse(e.startsAt) !== Date.parse(policy.effectiveFrom) || Date.parse(e.expiresAt) !== Date.parse(policy.effectiveUntil) || Date.parse(e.expiresAt) <= Date.parse(e.startsAt)) errors.push('Exception dates must match a finite policy window.')
    if (!Array.isArray(e.organizationIds) || !e.organizationIds.length || e.organizationIds.some((oid) => !m.organizationIds.includes(oid))) errors.push('Exception organizational scope must stay within the policy scope.')
    if (e.subjectIds !== undefined && (!Array.isArray(e.subjectIds) || !e.subjectIds.length || !e.subjectIds.every(id))) errors.push('Exception subjects must be explicit identifiers.')
    if (Object.hasOwn(e, 'approvedBy') || Object.hasOwn(e, 'approvals')) errors.push('Exception approval comes from independent workflow reviews, never submitted metadata.')
  }
  return errors
}

/** Scope/window check for a reviewed exception. The owning lifecycle supplies published policies. */
export const exceptionApplies = (policy, facts, at) => {
  const e = policy.metadata?.exception
  const organizations = [facts.policyScope?.organizationId, ...(policy.metadata?.includeDescendants ? facts.policyScope?.ancestorIds || [] : [])]
  return !e || (Array.isArray(e.organizationIds) && Date.parse(e.startsAt) <= Date.parse(at) && Date.parse(at) < Date.parse(e.expiresAt)
    && e.organizationIds.some((id) => organizations.includes(id))
    && (!e.subjectIds || e.subjectIds.includes(facts.subject?.id)))
}

/** Relationship cycles cannot remove all controls through mutually overriding parents. */
export const policyRelationshipCycles = (policies) => {
  const byId = new Map()
  for (const policy of policies) if (!byId.has(policy.id) || byId.get(policy.id).version <= policy.version) byId.set(policy.id, policy)
  const cycles = new Map()
  for (const id of byId.keys()) {
    const path = []; let current = id
    while (current && byId.has(current)) {
      if (path.includes(current)) { const cycle = path.slice(path.indexOf(current)).sort(); cycles.set(cycle.join('|'), cycle); break }
      path.push(current); current = byId.get(current).metadata?.relationship?.parentPolicyId
    }
  }
  return [...cycles.values()]
}

export const policyDisplayState = (policy, at) => Date.parse(at) < Date.parse(policy.effectiveFrom) ? 'scheduled'
  : policy.effectiveUntil && Date.parse(at) >= Date.parse(policy.effectiveUntil) ? 'expired' : 'active'
