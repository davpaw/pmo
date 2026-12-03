/** HigherEd public metadata producer contract, compatible with PMO public metadata v1.
 * No record values or executable discovery. The binding is installed by step 6.1.42.
 */
export const PMO_ENTITY_FORMAT = 1
export const PMO_ENTITY_UPSTREAM = Object.freeze({
  repository: 'davpaw/pmo',
  browser: '8f4ba3f1ea4d2846e25cb2a6a8785be0fa64ea86',
  agent: 'e63809480b602214658c78427c43caf800165770',
})
export const PMO_ENTITY_SOURCES = Object.freeze({
  templates: 'packages/customer-onboarding/src/templates.js',
  supply: 'packages/customer-onboarding/src/beta-entities.js',
  catalog: 'packages/setup-orchestrator/src/catalog-import.js',
  registry: 'src/contracts/gw-mcp-work-units.js',
  lifecycle: 'src/contracts/student-lifecycle.js',
  designs: 'src/contracts/module-designs.js',
  demo: 'packages/synthetic-data/src/gen/people.js',
  dictionary: 'packages/customer-onboarding/metadata/delivered-dictionary.json',
})
export const PMO_ENTITY_BOUNDS = Object.freeze({ files: 8, fileBytes: 512 * 1024, bytes: 2 * 1024 * 1024, tokens: 50000, entities: 200, fields: 100, evidence: 20 })
export const PMO_ENTITY_CONFIGURATION = Object.freeze({
  artifact: 'syntax-only metadata:print output (public metadata v1)',
  binding: 'packages/pmo/data/entities.json',
  report: 'packages/customer-onboarding/metadata/source-lock.json',
  command: 'npm --workspace @highered/customer-onboarding run metadata:check',
  production: 'unverified',
  credentials: 'none',
  customerDeclarations: 'reviewed public declarations v1; host governance sidecar, no module-overlay schema authority',
})

const safe = value => typeof value === 'string' && value.trim() && value.length <= 240 && !/(?:Bearer\s|(?:sk|ghp|gho)_[\w-]+|-----BEGIN|\b(?:password|token|secret)\s*[:=]|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|[\x00-\x1f])/i.test(value)
export const publicMetadataText = value => {
  if (!safe(value)) throw Error('Unsafe public metadata text')
  return value
}
/** Fail closed; no universal field-absence assertion exists in this API. */
export const pmoFieldPresence = (metadata, entityId, fieldName) => {
  const entity = metadata.entities.find(item => item.id === entityId)
  if (!entity || metadata.stale || metadata.coverage.truncated || entity.stale || entity.conflict) return 'unknown'
  if (entity.fields.some(field => field.name === fieldName)) return 'present'
  return entity.coverage === 'complete' ? 'absent-in-variant' : 'unknown'
}

export const PMO_DECLARATION_FORMAT = 1
export const PMO_DECLARATION_KEYS = Object.freeze(['description', 'privacy', 'fields'])
export const PMO_PRIVACY_CLASSES = Object.freeze(['public-metadata', 'sensitive-schema', 'unknown'])
const ID = /^[A-Za-z][A-Za-z0-9_.:-]{0,99}$/
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const SHA = /^[a-f0-9]{64}$/
const object = (value, keys, required = keys) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key)) || required.some(key => !Object.hasOwn(value, key))) throw Error('Invalid public declaration shape')
}
const id = value => { if (typeof value !== 'string' || !ID.test(value)) throw Error('Invalid public declaration id') }
const version = value => { if (typeof value !== 'string' || value.length > 60 || !VERSION.test(value)) throw Error('Invalid declaration version') }
const privacy = value => { if (!PMO_PRIVACY_CLASSES.includes(value)) throw Error('Invalid privacy classification') }
const list = (value, check, max = 100) => { if (!Array.isArray(value) || value.length > max) throw Error('Declaration limit'); value.forEach(check) }
const unique = values => { if (new Set(values).size !== values.length) throw Error('Declaration conflict') }
const boolean = value => { if (value !== null && typeof value !== 'boolean') throw Error('Invalid structural metadata') }
const nullableText = value => { if (value !== null) publicMetadataText(value) }

/** Validate a reviewed public source against producer-bound bytes, not client hashes.
 * A digest is content identity; a semantic version and deployment freshness are separate.
 */
const sourceEvidence = (ev, bindings) => {
  object(ev, ['id', 'path', 'line', 'endLine', 'symbol', 'sha256', 'revision', 'schemaVersion'])
  id(ev.id); publicMetadataText(ev.symbol)
  if (!Object.values(PMO_ENTITY_SOURCES).includes(ev.path)) throw Error('Unsupported declaration source')
  const source = bindings.find(item => item.path === ev.path)
  if (!source || !SHA.test(ev.sha256) || source.sha256 !== ev.sha256 || source.status === 'unknown') throw Error('Unverified declaration source')
  if (!Number.isInteger(ev.line) || ev.line < 1 || !Number.isInteger(ev.endLine) || ev.endLine < ev.line || ev.endLine > source.lines) throw Error('Invalid declaration source range')
  if (!source.declarations?.some(item => item.symbol === ev.symbol && item.line === ev.line && item.endLine === ev.endLine)) throw Error('Unsupported source declaration')
  if (ev.revision !== null && (!/^[a-f0-9]{40}$/.test(ev.revision) || ev.revision !== source.revision)) throw Error('Unverified source revision')
  if (ev.schemaVersion !== null) { version(ev.schemaVersion); if (source.schemaVersion !== ev.schemaVersion) throw Error('Unverified source version') }
}

/** Closed public descriptor matching the pinned upstream v1 format. No values,
 * descriptions, arbitrary paths or unknown attributes survive this boundary.
 */
const variantDescriptor = (entity, bindings) => {
  object(entity, ['id', 'name', 'aliases', 'variant', 'evidenceClass', 'schemaOwner', 'steward', 'consumers', 'workspaces', 'supply', 'sourceSystem', 'privacy', 'coverage', 'evidence', 'fields', 'relationships', 'override'])
  id(entity.id); publicMetadataText(entity.name); publicMetadataText(entity.variant)
  for (const key of ['schemaOwner', 'steward', 'supply', 'sourceSystem']) nullableText(entity[key])
  for (const key of ['aliases', 'consumers', 'workspaces']) list(entity[key], publicMetadataText, key === 'aliases' ? 10 : 50)
  privacy(entity.privacy)
  if (!['logical', 'import', 'schema', 'demo', 'deployment-unverified'].includes(entity.evidenceClass) || !['complete', 'partial', 'not-recorded'].includes(entity.coverage) || entity.override !== null) throw Error('Invalid variant authority')
  if (entity.coverage === 'complete' && !['import', 'schema', 'demo'].includes(entity.evidenceClass)) throw Error('Invalid complete schema')
  list(entity.evidence, ev => sourceEvidence(ev, bindings), 20); unique(entity.evidence.map(ev => ev.id))
  const refs = value => { list(value, id, 20); if (!value.length || value.some(ref => !entity.evidence.some(ev => ev.id === ref))) throw Error('Unresolved declaration evidence') }
  if (!entity.evidence.length || (entity.coverage === 'not-recorded' && entity.fields.length)) throw Error('Missing variant evidence')
  list(entity.fields, field => {
    object(field, ['id', 'name', 'type', 'required', 'nullable', 'constraints', 'key', 'privacy', 'evidence'])
    id(field.id); publicMetadataText(field.name); nullableText(field.type)
    for (const key of ['required', 'nullable', 'key']) boolean(field[key])
    list(field.constraints, publicMetadataText, 10); privacy(field.privacy); refs(field.evidence)
    if (!field.evidence.some(ref => {
      const ev = entity.evidence.find(item => item.id === ref)
      return bindings.find(source => source.path === ev.path)?.declarations.some(item => item.symbol === ev.symbol && item.line === ev.line && item.endLine === ev.endLine && item.fields.includes(field.name))
    })) throw Error('Unsupported field source')
  }, PMO_ENTITY_BOUNDS.fields)
  unique(entity.fields.map(field => field.id)); unique(entity.fields.map(field => field.name))
  list(entity.relationships, rel => {
    object(rel, ['id', 'target', 'field', 'targetField', 'cardinality', 'evidence'])
    id(rel.id); id(rel.target); nullableText(rel.field); nullableText(rel.targetField); refs(rel.evidence)
    if (rel.cardinality !== null && !['one-to-one', 'one-to-many', 'many-to-one', 'many-to-many'].includes(rel.cardinality)) throw Error('Invalid relationship')
  })
  unique(entity.relationships.map(rel => rel.id))
}

const validateDeclaration = (declaration, bindings) => {
  object(declaration, ['id', 'kind', 'owner', 'steward', 'scope', 'version', 'base', 'provenance', 'enrichment', 'variant'], ['id', 'kind', 'owner', 'steward', 'scope', 'version', 'base', 'provenance'])
  id(declaration.id); publicMetadataText(declaration.owner); publicMetadataText(declaration.steward); publicMetadataText(declaration.scope); version(declaration.version)
  object(declaration.base, ['entityId', 'identities']); id(declaration.base.entityId)
  list(declaration.base.identities, identity => {
    object(identity, ['path', 'sha256'])
    if (!Object.values(PMO_ENTITY_SOURCES).includes(identity.path) || !SHA.test(identity.sha256)) throw Error('Invalid base identity')
  }, 20)
  unique(declaration.base.identities.map(identity => identity.path))
  sourceEvidence(declaration.provenance, bindings)
  if (declaration.kind === 'enrichment') {
    if (Object.hasOwn(declaration, 'variant')) throw Error('Structural replacement unsupported')
    object(declaration.enrichment, PMO_DECLARATION_KEYS, [])
    if (!Object.keys(declaration.enrichment).length) throw Error('Empty enrichment')
    const enrich = value => {
      object(value, ['description', 'privacy'], [])
      if (value.description !== undefined) {
        publicMetadataText(value.description)
        if (/\b(?:private|confidential|row|record|example|default|sample|credential|canary)\b|[<>]/i.test(value.description)) throw Error('Private or value-bearing description')
      }
      if (value.privacy !== undefined) privacy(value.privacy)
    }
    enrich(Object.fromEntries(Object.entries(declaration.enrichment).filter(([key]) => key !== 'fields')))
    if (declaration.enrichment.fields !== undefined) {
      object(declaration.enrichment.fields, Object.keys(declaration.enrichment.fields), [])
      if (Object.keys(declaration.enrichment.fields).length > 100) throw Error('Declaration limit')
      for (const [key, value] of Object.entries(declaration.enrichment.fields)) { id(key); enrich(value) }
    }
  } else if (declaration.kind === 'variant') {
    if (Object.hasOwn(declaration, 'enrichment')) throw Error('Mixed variant authority')
    variantDescriptor(declaration.variant, bindings)
    if (declaration.variant.id === declaration.base.entityId || declaration.variant.schemaOwner !== declaration.owner || declaration.variant.steward !== declaration.steward) throw Error('Independent variant ownership required')
    if (!declaration.variant.evidence.some(ev => JSON.stringify(ev) === JSON.stringify(declaration.provenance))) throw Error('Variant provenance required')
  } else throw Error('Unsupported declaration kind')
}

/** Host sidecar + upstream-compatible projection. Failed declarations are value-free
 * diagnostics; no last-writer-wins. Quarantine clears field/edge authority in the
 * serialized projection, since upstream manifests cannot carry host stale flags.
 */
const PRIVACY_RANK = { 'public-metadata': 0, 'sensitive-schema': 1 }
const widens = (recorded, declared) => declared !== undefined && recorded in PRIVACY_RANK && !(PRIVACY_RANK[declared] >= PRIVACY_RANK[recorded])

export const governPmoEntityDeclarations = ({ metadata, bindings, declarations = [], overlay = null, generatedAt = null, mode = 'local' }) => {
  const effective = structuredClone(metadata)
  const governance = { version: 1, generatedAt, mode, deployment: 'unverified', declarations: [], entities: [] }
  const validTime = generatedAt === null || (typeof generatedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(generatedAt) && Number.isFinite(Date.parse(generatedAt)))
  if (!['local', 'static'].includes(mode) || !validTime) throw Error('Invalid generation identity')
  const blocked = new Set(), candidates = [], enrichments = new Map()
  const issue = (index, status, target = null) => {
    governance.declarations.push({ index, status, entityId: target })
    if (target) blocked.add(target)
    effective.coverage.unsupported++
  }
  if (!Array.isArray(declarations) || declarations.length > 100 || JSON.stringify(declarations).length > PMO_ENTITY_BOUNDS.fileBytes) throw Error('Declaration limit')
  declarations.forEach((declaration, index) => {
    const target = typeof declaration?.base?.entityId === 'string' && ID.test(declaration.base.entityId) ? declaration.base.entityId : null
    try {
      validateDeclaration(declaration, bindings)
      const base = metadata.entities.find(entity => entity.id === target)
      const identities = base ? [...new Map(base.evidence.map(ev => [ev.path, ev.sha256])).entries()].sort() : []
      const recorded = declaration.base.identities.map(ev => [ev.path, ev.sha256]).sort()
      if (!base || !recorded.length || JSON.stringify(identities) !== JSON.stringify(recorded) || identities.some(([path, sha]) => !bindings.some(source => source.path === path && source.sha256 === sha))) {
        issue(index, 'stale-base', declaration.kind === 'variant' ? declaration.variant.id : target)
        if (declaration.kind === 'variant') candidates.push({ declaration, index, stale: true })
        return
      }
      if (declaration.kind === 'enrichment' && Object.keys(declaration.enrichment.fields ?? {}).some(key => !base.fields.some(field => field.id === key))) throw Error('Unsupported field enrichment')
      // A declaration may narrow a recorded class, never widen it: the dictionary's class is the ceiling (6.1.59).
      if (declaration.kind === 'enrichment' && (widens(base.privacy, declaration.enrichment.privacy) || Object.entries(declaration.enrichment.fields ?? {}).some(([key, value]) => widens(base.fields.find(field => field.id === key).privacy, value.privacy)))) throw Error('Privacy widening unsupported')
      candidates.push({ declaration, index })
    } catch {
      const changedBase = Array.isArray(declaration?.base?.identities) && declaration.base.identities.some(identity => Object.values(PMO_ENTITY_SOURCES).includes(identity?.path) && SHA.test(identity?.sha256) && bindings.some(source => source.path === identity.path && source.sha256 !== identity.sha256))
      issue(index, changedBase ? 'stale-base' : 'unsupported', target)
    }
  })
  const claims = new Map()
  for (const candidate of candidates) {
    const d = candidate.declaration
    const keys = [`declaration:${d.id}`, ...(d.kind === 'variant' ? [`variant:${d.variant.id}`] : Object.entries(d.enrichment).flatMap(([key, value]) => key === 'fields' ? Object.entries(value).flatMap(([field, props]) => Object.keys(props).map(prop => `${d.base.entityId}:${field}:${prop}`)) : [`${d.base.entityId}:${key}`]))]
    for (const key of keys) { const owners = claims.get(key) ?? []; owners.push(candidate); claims.set(key, owners) }
    if (d.kind === 'variant' && metadata.entities.some(entity => entity.id === d.variant.id)) blocked.add(d.variant.id)
  }
  for (const owners of claims.values()) if (owners.length > 1) for (const { declaration } of owners) blocked.add(declaration.kind === 'variant' ? declaration.variant.id : declaration.base.entityId)
  for (const { declaration: d, index, stale } of candidates) {
    const target = d.kind === 'variant' ? d.variant.id : d.base.entityId
    if (d.kind === 'variant' && !effective.entities.some(entity => entity.id === target)) {
      const variant = structuredClone(d.variant)
      variant.override = { baseEntity: d.base.entityId, baseIdentity: d.base.identities[0]?.sha256 ?? d.provenance.sha256, owner: d.owner, version: d.version, evidence: [d.provenance.id] }
      effective.entities.push(variant)
    }
    if (blocked.has(target)) { if (!stale) issue(index, 'conflict', target); continue }
    if (d.kind === 'enrichment') {
      const entity = effective.entities.find(item => item.id === target)
      if (d.enrichment.privacy !== undefined) entity.privacy = d.enrichment.privacy
      for (const [key, value] of Object.entries(d.enrichment.fields ?? {})) if (value.privacy !== undefined) entity.fields.find(field => field.id === key).privacy = value.privacy
      const entries = enrichments.get(target) ?? []; entries.push({ id: d.id, owner: d.owner, steward: d.steward, scope: d.scope, version: d.version, provenance: structuredClone(d.provenance), enrichment: structuredClone(d.enrichment) }); enrichments.set(target, entries)
    }
    governance.declarations.push({ index, status: 'current', entityId: target, review: { id: d.id, kind: d.kind, owner: d.owner, steward: d.steward, scope: d.scope, version: d.version, base: structuredClone(d.base), provenance: structuredClone(d.provenance) } })
  }
  // Free-form module settings remain valid overlays, but never entity authority.
  if (overlay && Object.values(overlay.config ?? {}).some(change => change && Object.hasOwn(change, 'settings') && Object.keys(change.settings ?? {}).some(key => /entit|schema|field|pronoun/i.test(key)))) {
    issue(null, 'unsupported-module-settings')
    for (const entity of effective.entities) blocked.add(entity.id)
  }
  if (effective.entities.length > PMO_ENTITY_BOUNDS.entities) throw Error('Declaration entity limit')
  for (const entity of effective.entities) {
    const unresolved = entity.relationships.some(rel => {
      const target = effective.entities.find(item => item.id === rel.target)
      return !target || blocked.has(rel.target) || (rel.field !== null && !entity.fields.some(field => field.id === rel.field)) || (rel.targetField !== null && !target.fields.some(field => field.id === rel.targetField))
    })
    if (unresolved) { blocked.add(entity.id); issue(null, 'unresolved-reference', entity.id) }
  }
  // Propagate quarantine to references regardless of descriptor order.
  let changed = true
  while (changed) { changed = false; for (const entity of effective.entities) if (!blocked.has(entity.id) && entity.relationships.some(rel => blocked.has(rel.target))) { blocked.add(entity.id); changed = true } }
  for (const entity of effective.entities) {
    governance.entities.push({ entityId: entity.id, status: blocked.has(entity.id) ? 'unverified' : 'current', enrichment: blocked.has(entity.id) ? [] : enrichments.get(entity.id) ?? [], sources: entity.evidence.map(ev => ({ path: ev.path, contentDigest: ev.sha256, sourceVersion: ev.schemaVersion, revision: ev.revision, worktreeIdentity: bindings.find(source => source.path === ev.path)?.identity ?? 'unverified' })) })
    if (blocked.has(entity.id)) { entity.coverage = 'not-recorded'; entity.fields = []; entity.relationships = [] }
  }
  governance.declarations.sort((a, b) => (a.index ?? 1000) - (b.index ?? 1000) || a.status.localeCompare(b.status))
  if (JSON.stringify({ metadata: effective, governance }).length > PMO_ENTITY_BOUNDS.fileBytes) throw Error('Governed metadata limit')
  return { metadata: effective, governance }
}