import { POLICY_TAXONOMY, validatePolicyMetadata } from '../../../src/contracts/policy.js'

const intersects = (a = [], b = []) => !a.length || a.some((id) => b.includes(id))
export const policyStateAt = (policy, at) => Date.parse(at) < Date.parse(policy.effectiveFrom) ? 'scheduled' : policy.effectiveUntil && Date.parse(at) >= Date.parse(policy.effectiveUntil) ? 'expired' : 'active'

/** Organization closure is supplied by the trusted server snapshot, never inferred from names. */
export const policyApplicability = (policy, scope = {}) => {
  const m = policy.metadata
  if (!m) return { status: 'legacy', applies: true, reason: 'Legacy policy: executable behavior retained; inventory metadata is incomplete.' }
  if (validatePolicyMetadata(m).length) return { status: 'unknown', applies: false, reason: 'Invalid policy metadata.' }
  if (!scope.institutionId || !scope.organizationId) return { status: 'unknown', applies: false, reason: 'Institution and organization context are required.' }
  if (m.institutionId !== scope.institutionId) return { status: 'excluded', applies: false, reason: 'Different institution.' }
  const organizations = [scope.organizationId, ...(m.includeDescendants ? scope.ancestorIds || [] : [])]
  if (!intersects(m.organizationIds, organizations)) return { status: 'excluded', applies: false, reason: 'Organization is outside policy scope.' }
  for (const [key, values] of Object.entries({ workspaceIds: [scope.workspaceId].filter(Boolean), moduleIds: [scope.moduleId].filter(Boolean), jurisdictions: scope.jurisdictions || [], roles: scope.roles || [], populations: scope.populations || [], dataClasses: scope.dataClasses || [] })) {
    if (m[key].length && !values.length) return { status: 'unknown', applies: false, reason: `Missing ${key} context.` }
    if (!intersects(m[key], values)) return { status: 'excluded', applies: false, reason: `Outside ${key} applicability.` }
  }
  return { status: 'included', applies: true, inherited: !m.organizationIds.includes(scope.organizationId), reason: 'Explicit organizational and operational applicability matched.' }
}

/** Independent facets are conjunctive; tags within one selected facet are disjunctive. */
export const policyInventory = ({ policies = [], filters = {}, at = new Date().toISOString() } = {}) => {
  const state = (policy) => policies.some((p) => p.id === policy.id && p.version > policy.version && Date.parse(p.effectiveFrom) <= Date.parse(at)) ? 'superseded' : policyStateAt(policy, at)
  const rows = policies.filter((policy) => {
    const m = policy.metadata || {}
    if (filters.search && !`${policy.id} ${policy.title} ${policy.objective} ${(m.sources || []).map((s) => s.reference).join(' ')}`.toLowerCase().includes(String(filters.search).toLowerCase())) return false
    for (const [key, field] of Object.entries({ category: 'categories', framework: 'frameworks', organization: 'organizationIds', workspace: 'workspaceIds', module: 'moduleIds', jurisdiction: 'jurisdictions' })) {
      const wanted = filters[key] ? String(filters[key]).split(',') : []
      if (wanted.length && !wanted.some((id) => (m[field] || []).includes(id))) return false
    }
    return (!filters.owner || filters.owner === m.ownerId) && (!filters.duration || filters.duration === m.duration)
      && (!filters.state || filters.state === state(policy))
  }).map((policy) => ({ ...policy, inventory: { state: state(policy), metadataComplete: Boolean(policy.metadata), enforcement: policy.metadata?.enforcement || 'unmapped' } }))
  const distinct = new Set(rows.map((policy) => policy.id)).size
  const groups = new Map()
  const facets = { workspace: 'workspaceIds', module: 'moduleIds', category: 'categories', organization: 'organizationIds', framework: 'frameworks', jurisdiction: 'jurisdictions' }
  const field = Object.hasOwn(facets, filters.groupBy) ? facets[filters.groupBy] : null
  for (const row of rows) for (const group of field ? row.metadata?.[field]?.length ? row.metadata[field] : ['unclassified'] : [row.inventory.state]) {
    if (!groups.has(group)) groups.set(group, new Set())
    groups.get(group).add(row.id)
  }
  return { rows, total: distinct, versions: rows.length, groups: Object.fromEntries([...groups].map(([key, ids]) => [key, ids.size])), at, taxonomy: POLICY_TAXONOMY }
}
