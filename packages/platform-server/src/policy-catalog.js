import { GW_MCP_DOMAIN_MODULES, GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { POLICY_TAXONOMY, validatePolicyMetadata, validatePolicyRequirement } from '../../../src/contracts/policy.js'
import { policyApplicability, policyInventory } from '@highered/policy-engine'
import { PolicyWorkflowError } from './policy-lifecycle.js'

export const POLICY_CATALOG_KEY = 'policy-catalog-v1'
const copy = (value) => JSON.parse(JSON.stringify(value))
const fail = (code, message) => { throw new PolicyWorkflowError(code, message) }
const id = (value) => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(value)
const unique = (values) => Array.isArray(values) && values.length <= 500 && new Set(values).size === values.length

export const policyCatalogConfigurationErrors = (config) => {
  const errors = []
  if (!config || !Array.isArray(config.organizations) || !Array.isArray(config.assignments) || !Array.isArray(config.requirements)) return ['Organizations, assignments and requirements must be arrays.']
  if (JSON.stringify(config).length > 500000) return ['Policy catalog configuration exceeds its bound.']
  const organizations = new Map(config.organizations.map((o) => [o?.id, o]))
  if (new Set(config.organizations.map((o) => o?.institutionId)).size !== 1) errors.push('One college per deployment: policy catalog configuration must name exactly one institution.')
  if (!unique(config.organizations.map((o) => o?.id))) errors.push('Organization ids must be distinct.')
  for (const o of config.organizations) {
    if (!id(o?.id) || !id(o.institutionId)) { errors.push('Organization identity is invalid.'); continue }
    const seen = new Set([o.id]); let parent = o.parentId
    while (parent) {
      const entry = organizations.get(parent)
      if (!entry || entry.institutionId !== o.institutionId || seen.has(parent)) { errors.push('Organization ancestry is invalid or cyclic.'); break }
      seen.add(parent); parent = entry.parentId
    }
  }
  for (const a of config.assignments) {
    if (!id(a?.actorId) || !id(a.institutionId) || !unique(a.organizationIds) || !a.organizationIds?.length || !unique(a.actions) || !a.actions?.length || a.actions.some((action) => !['read', 'write', 'review'].includes(action))) { errors.push('Policy assignment is invalid.'); continue }
    if (a.organizationIds.some((oid) => organizations.get(oid)?.institutionId !== a.institutionId)) errors.push('Assignment references an organization in another institution or an unknown organization.')
  }
  if (!unique(config.requirements.map((r) => r?.id))) errors.push('Requirement ids must be distinct.')
  for (const r of config.requirements) {
    errors.push(...validatePolicyRequirement(r))
    if (!r || typeof r !== 'object') continue
    if (r.organizationIds?.some((oid) => organizations.get(oid)?.institutionId !== r.institutionId)) errors.push('Requirement references an unknown or foreign organization.')
    if (r.workspaceIds?.some((wid) => !GW_MCP_DOMAIN_MODULES.some((m) => m.id === wid)) || r.moduleIds?.some((mid) => !GW_MCP_DOMAIN_MODULES.some((m) => m.id === mid))) errors.push('Requirement references an unknown workspace/module.')
  }
  for (const key of ['categories', 'frameworks']) {
    const values = config.taxonomy?.[key] || POLICY_TAXONOMY[key]
    if (!unique(values) || !values.every(id)) errors.push(`Taxonomy ${key} is invalid.`)
  }
  if (config.subjectOrganizations !== undefined) {
    if (!Array.isArray(config.subjectOrganizations) || !unique(config.subjectOrganizations.map((s) => s?.subjectId))) errors.push('Subject organization mappings must be distinct.')
    else for (const row of config.subjectOrganizations) if (!id(row?.subjectId) || !organizations.has(row.organizationId)) errors.push('A subject mapping needs a known organization and a subject identifier.')
  }
  if (!id(config.ownerId) || !id(config.requirementsOwnerId)) errors.push('Catalog and requirement stewardship are required.')
  return errors
}

/** Uses existing durable policy storage. Configuration is approved by an authenticated administrator. */
export const createPolicyCatalog = ({ storage, policies, now = () => new Date().toISOString(), audit = () => {}, nameOf = () => null }) => {
  let configuration = null
  const load = () => {
    const raw = storage.getItem(POLICY_CATALOG_KEY)
    if (!raw) return null
    let parsed
    try { parsed = JSON.parse(raw) } catch { fail('POLICY_CATALOG_CORRUPT', 'Policy catalog configuration is unreadable.') }
    if (policyCatalogConfigurationErrors(parsed).length) fail('POLICY_CATALOG_CORRUPT', 'Policy catalog configuration is invalid.')
    return parsed
  }
  configuration = load()
  const refresh = () => { configuration = load(); return configuration }
  const ancestors = (organizationId) => {
    const result = []; let entry = configuration?.organizations.find((o) => o.id === organizationId)
    while (entry?.parentId) { result.push(entry.parentId); entry = configuration.organizations.find((o) => o.id === entry.parentId) }
    return result
  }
  const assigned = (actor, institutionId, organizationId, action) => actor?.kind === 'person' && (configuration?.assignments || []).some((a) => a.actorId === actor.id && a.institutionId === institutionId && a.actions.includes(action) && a.organizationIds.some((oid) => oid === organizationId || ancestors(organizationId).includes(oid)))
  const can = (actor, policy, action = 'read') => {
    refresh()
    if (!configuration) return !policy.metadata
    if (!policy.metadata) return actor?.roles?.includes('institution-admin') && action === 'read'
    const m = policy.metadata
    if (validatePolicyMetadata(m).length) return false
    if (action === 'read' && m.includeDescendants && actor?.kind === 'person' && configuration.assignments.some((a) => a.actorId === actor.id && a.institutionId === m.institutionId && a.actions.includes('read') && a.organizationIds.some((oid) => m.organizationIds.some((parent) => ancestors(oid).includes(parent))))) return true
    return m.organizationIds.every((oid) => assigned(actor, m.institutionId, oid, action))
  }
  const requireScope = (actor, policy, action = 'read') => {
    if (policy.metadata && validatePolicyMetadata(policy.metadata).length) fail('POLICY_INVALID', 'Policy inventory metadata is invalid.')
    if (!can(actor, policy, action)) fail('POLICY_SCOPE_REQUIRED', 'The policy is outside your assigned institution or organizational scope.')
    if (policy.metadata) {
      const m = policy.metadata
      const errors = validatePolicyMetadata(m)
      if (errors.length) fail('POLICY_INVALID', errors.join('; '))
      if (m.organizationIds.some((oid) => configuration.organizations.find((o) => o.id === oid)?.institutionId !== m.institutionId)) fail('POLICY_INVALID', 'Unknown or foreign organization.')
      for (const key of ['workspaceIds', 'moduleIds']) if (m[key].some((mid) => !GW_MCP_DOMAIN_MODULES.some((unit) => unit.id === mid))) fail('POLICY_INVALID', 'Unknown workspace/module.')
      for (const key of ['categories', 'frameworks']) if (m[key].some((tag) => !(configuration.taxonomy?.[key] || POLICY_TAXONOMY[key]).includes(tag))) fail('POLICY_INVALID', 'Unknown taxonomy value.')
      for (const unit of policy.appliesTo?.workUnitIds || []) if (!GW_MCP_WORK_UNIT_REGISTRY.some((item) => item.id === unit)) fail('POLICY_INVALID', 'Unknown work unit.')
      if (m.relationship.mode !== 'accumulate') {
        const parent = policies.history(m.relationship.parentPolicyId).at(-1)
        if (!parent?.metadata || parent.metadata.institutionId !== m.institutionId || parent.id === policy.id) fail('POLICY_INVALID', 'Unknown or invalid parent policy relationship.')
        if (m.relationship.mode === 'override' && !parent.metadata.allowOverride) fail('POLICY_INVALID', 'The parent policy does not permit a scoped override.')
        if (m.organizationIds.some((oid) => !parent.metadata.organizationIds.some((pid) => pid === oid || (parent.metadata.includeDescendants && ancestors(oid).includes(pid))))) fail('POLICY_INVALID', 'A local relationship cannot extend beyond its parent organizational scope.')
      }
    }
  }
  const context=actor=>{
      refresh()
      const organizations=(configuration?.organizations || []).filter(o=>['read','write','review'].some(action=>assigned(actor,o.institutionId,o.id,action))).map(o=>({...copy(o),actions:['read','write','review'].filter(action=>assigned(actor,o.institutionId,o.id,action))}))
      return {canCreate:actor?.kind==='person'&&actor.roles?.includes('policy-author')&&(!configuration||organizations.some(o=>o.actions.includes('write'))),configured:Boolean(configuration),organizations,taxonomy:copy(configuration?.taxonomy || POLICY_TAXONOMY)}
  }
  return {
    context,
    scopedRequirements(actor) {refresh();const organizations=(configuration?.organizations||[]).filter(o=>assigned(actor,o.institutionId,o.id,'read'));return copy((configuration?.requirements||[]).filter(r=>organizations.some(o=>o.institutionId===r.institutionId&&r.organizationIds.some(id=>[o.id,...ancestors(o.id)].includes(id)))))},
    matchesOrganization(policy,organizationId) {refresh();const m=policy.metadata;return Boolean(m)&&configuration?.organizations.some(o=>o.id===organizationId&&o.institutionId===m.institutionId)&&(m.organizationIds.includes(organizationId)||(m.includeDescendants&&m.organizationIds.some(id=>ancestors(organizationId).includes(id))))},
    ownerAllowed(ownerId,policy) {refresh();const m=policy.metadata;return Boolean(m)&&m.organizationIds.every(oid=>assigned({id:ownerId,kind:'person'},m.institutionId,oid,'read'))},
    configured: () => Boolean(refresh()),
    revision: () => JSON.stringify(refresh()),
    can, requireScope,
    runtimeScope(subjectId, trustedFacts = {}) {
      refresh()
      const row = configuration?.subjectOrganizations?.find((s) => s.subjectId === subjectId)
      const organizationId = row?.organizationId || (configuration?.organizations.some((o) => o.id === trustedFacts?.organizationId) ? trustedFacts.organizationId : undefined)
      return { jurisdictions: trustedFacts?.jurisdictions || [], populations: trustedFacts?.populations || [], dataClasses: trustedFacts?.dataClasses || [], institutionId: configuration?.organizations[0]?.institutionId, organizationId, ancestorIds: organizationId ? ancestors(organizationId) : [] }
    },
    findingScope(policy) {
      const m=policy.metadata
      if(!m)return{}
      return copy({institutionId:m.institutionId,organizationIds:m.organizationIds,includeDescendants:m.includeDescendants,workspaceIds:m.workspaceIds,moduleIds:m.moduleIds,jurisdictions:m.jurisdictions,roles:m.roles,populations:m.populations,dataClasses:m.dataClasses,frameworks:m.frameworks,sources:(m.sources||[]).map(source=>({id:source.id,reference:source.reference,section:source.section}))})
    },
    scopeForPolicy(policy) {
      refresh()
      const m = policy.metadata
      if (!m) return {}
      return { institutionId: m.institutionId, organizationId: m.organizationIds[0], ancestorIds: ancestors(m.organizationIds[0]), jurisdictions: m.jurisdictions, populations: m.populations, dataClasses: m.dataClasses }
    },
    validateSimulationScopes({ actor, scenarios }) {
      refresh()
      if (!Array.isArray(scenarios) || scenarios.length > 100) fail('SIMULATION_INVALID', 'At most 100 scenarios are accepted.')
      if (!configuration) return
      for (const scenario of scenarios) {
        const scope = scenario?.context?.policyScope
        if (!scope || !assigned(actor, scope.institutionId, scope.organizationId, 'write')) fail('POLICY_SCOPE_REQUIRED', 'A synthetic scenario must use your assigned organizational scope.')
        if (JSON.stringify(scope.ancestorIds || []) !== JSON.stringify(ancestors(scope.organizationId))) fail('SIMULATION_INVALID', 'Scenario ancestry must match the pinned organization snapshot.')
      }
    },
    simulationInputs({ actor, policy }) {
      requireScope(actor, policy, 'write')
      refresh()
      if (!configuration || !policy.metadata) return { scopes: [{}], requirements: [], organizationSnapshot: [] }
      const m = policy.metadata
      const selected = configuration.organizations.filter((o) => m.organizationIds.includes(o.id) || (m.includeDescendants && m.organizationIds.some((id) => ancestors(o.id).includes(id))))
      const scopes = selected.map((o) => ({ institutionId: o.institutionId, organizationId: o.id, ancestorIds: ancestors(o.id), jurisdictions: m.jurisdictions, populations: m.populations, dataClasses: m.dataClasses }))
      const requirements = configuration.requirements.filter((r) => r.institutionId === m.institutionId && selected.some((o) => r.organizationIds.some((id) => [o.id, ...ancestors(o.id)].includes(id))))
      const needed = new Set(selected.flatMap((o) => [o.id, ...ancestors(o.id)]))
      return { scopes, requirements: copy(requirements), organizationSnapshot: copy(configuration.organizations.filter((o) => needed.has(o.id))) }
    },
    configure({ actor, config }) {
      if (actor?.kind !== 'person' || !actor.roles?.includes('institution-admin')) fail('ROLE_REQUIRED', 'An institution administrator must approve policy catalog configuration.')
      const errors = policyCatalogConfigurationErrors(config)
      if (errors.length) fail('POLICY_INVALID', errors.join('; '))
      if (config.requirements.some((r) => r.approvedBy !== actor.id)) fail('POLICY_INVALID', 'The configuring administrator must approve the requirement mappings.')
      const next = { ...copy(config), requirements: config.requirements.map((r) => ({ ...copy(r), approvedAt: now() })), approvedBy: actor.id, approvedAt: now() }
      const save = () => { storage.setItem(POLICY_CATALOG_KEY, JSON.stringify(next)); configuration = next }
      if (storage.withLock) storage.withLock('policy-registry-v1', save); else save()
      audit('policy.catalog_configured', actor, { organizationCount: next.organizations.length, requirementCount: next.requirements.length })
      return { configured: true, approvedAt: next.approvedAt }
    },
    list({ actor, filters = {} }) {
      const at = filters.at || now()
      if (!Number.isFinite(Date.parse(at))) fail('POLICY_INVALID', 'A valid as-of date is required.')
      const history=policies.history(),latest=new Map();for(const policy of history)if(!latest.has(policy.id)||latest.get(policy.id).version<policy.version)latest.set(policy.id,policy)
      const candidates = history.filter((policy) => can(actor, policy))
      const selected = filters.history === 'true' ? candidates : candidates.filter((policy) => !candidates.some((other) => other.id === policy.id && other.version > policy.version && Date.parse(other.effectiveFrom) <= Date.parse(at)))
      const result=policyInventory({ policies: selected, filters, at })
      const drafts=new Map(policies.listDrafts().map(draft=>[draft.id,draft]))
      // Who wrote a published version and why come from the draft it was published from; the reviewers are already on the version.
      const provenanceOf=policy=>{const draft=drafts.get(policy.publication?.draftId);if(!draft)return undefined;const authorName=nameOf(actor,draft.author?.id);return{authorId:draft.author?.id,...(authorName?{authorName}:{}),reason:draft.changeNote,rollbackOf:draft.rollbackOf}}
      // Reviewer names are added only where the caller may read people's names (nameOf); everyone else keeps the identifiers.
      const reviewed=policy=>policy.publication?.reviewers?.length?{...policy.publication,reviewers:policy.publication.reviewers.map(r=>{const name=nameOf(actor,r.actorId);return name?{...r,name}:r})}:policy.publication
      result.rows=result.rows.map(policy=>({...policy,...(policy.publication?{publication:reviewed(policy)}:{}),provenance:provenanceOf(policy),capabilities:{write:actor?.kind==='person'&&actor.roles?.includes('policy-author')&&can(actor,policy,'write')&&can(actor,latest.get(policy.id)||policy,'write'),review:actor?.kind==='person'&&actor.roles?.includes('policy-reviewer')&&can(actor,policy,'review')}}))
      return {...result,context:context(actor)}
    },
    requirements({ actor, institutionId, organizationId }) {
      refresh()
      if (!assigned(actor, institutionId, organizationId, 'read')) fail('POLICY_SCOPE_REQUIRED', 'Requirement scope is not assigned.')
      const rows = configuration.requirements.filter((r) => r.institutionId === institutionId && r.organizationIds.some((oid) => oid === organizationId || ancestors(organizationId).includes(oid)))
      return { rows: copy(rows), coverage: rows.length ? 'defined' : 'unknown', at: now() }
    },
    explain({ actor, scope, at = now() }) {
      refresh()
      if (!Number.isFinite(Date.parse(at))) fail('POLICY_INVALID', 'A valid as-of date is required.')
      if (!assigned(actor, scope.institutionId, scope.organizationId, 'read')) fail('POLICY_SCOPE_REQUIRED', 'Effective-set scope is not assigned.')
      const trusted = { ...scope, ancestorIds: ancestors(scope.organizationId) }
      const rows = policies.history().filter((p) => can(actor, p)).map((p) => ({ id: p.id, version: p.version, ...policyApplicability(p, trusted), state: policyInventory({ policies: [p], at }).rows[0].inventory.state }))
      return { rows, at, scope: trusted, precedence: 'Compatible obligations accumulate. Refinement/override requires an explicit parent relationship; labels never confer precedence.' }
    },
  }
}
