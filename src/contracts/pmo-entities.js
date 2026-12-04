/** HigherEd public metadata producer contract, compatible with PMO public metadata v1 and v2.
 * No record values or executable discovery. The binding is installed by step 6.1.42.
 */
export const PMO_ENTITY_FORMAT = 2
export const PMO_ENTITY_UPSTREAM = Object.freeze({
  repository: 'davpaw/pmo',
  browser: '02ba5847f0e0c2614f12b66e85deb72291479719',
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
  artifact: 'syntax-only metadata:print output (public metadata v2)',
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
  if (effective.version === 2) {
    effective.physical = effective.physical.filter(binding => !blocked.has(binding.entityId))
    const bindingIds = new Set(effective.physical.map(binding => binding.id))
    effective.physical.forEach(binding => { binding.foreignKeys = binding.foreignKeys.filter(key => bindingIds.has(key.target)) })
    effective.security = effective.security.filter(entry => !blocked.has(entry.entityId))
  }
  governance.declarations.sort((a, b) => (a.index ?? 1000) - (b.index ?? 1000) || a.status.localeCompare(b.status))
  if (JSON.stringify({ metadata: effective, governance }).length > PMO_ENTITY_BOUNDS.fileBytes) throw Error('Governed metadata limit')
  return { metadata: effective, governance }
}
/* ---------------------------------------------------------------------------------------------------------------
 * Persistence extension version 1 (step 6.1.52), produced for upstream davpaw/pmo 4.2.8 (reader accepts 1 and 2;
 * HigherEd produces 1 only: no store introspection). A separate closed document bound to the entity v1 metadata by
 * `base.metadataIdentity`; entity v1 is unchanged. It describes where the delivered CSV entities are persisted, from a
 * second finite list of public sources read as syntax only. No database, runtime path, tenant key or value is read.
 * ------------------------------------------------------------------------------------------------------------- */
export const PMO_PERSISTENCE_FORMAT = Object.freeze({ extension: 'persistence', version: 1 })
export const PMO_PERSISTENCE_UPSTREAM = Object.freeze({ repository: 'davpaw/pmo', contract: '7664e05', reader: 'df4376c5b32675c90f7887afd4c71a0ab48f7bb6', rules: 'entity-assessment-1' })
/** The persistence sources, separate from the entity sources: they add no entity, field or edge authority. */
export const PMO_PERSISTENCE_SOURCES = Object.freeze({
  ddl: 'packages/platform-server/src/postgres-storage.js',
  selector: 'packages/platform-server/src/storage-select.js',
  importer: 'packages/platform-server/src/data-import.js',
  envelope: 'packages/platform-server/src/record-envelope-store.js',
  wiring: 'packages/platform-server/src/api.js',
})
/** The upstream limits (entity-persistence.js PERSISTENCE_LIMITS) plus the host's source bounds. */
export const PMO_PERSISTENCE_LIMITS = Object.freeze({ files: 5, bytes: 512 * 1024, variants: 200, layers: 6, fields: 100, indexes: 50, migrations: 100, serializers: 20, evidence: 20, dependencies: 500, notes: 20 })
export const PMO_PERSISTENCE_LAYERS = Object.freeze(['physical-ddl', 'payload', 'logical', 'import', 'demo', 'customer'])
export const PMO_PERSISTENCE_BACKENDS = Object.freeze(['sqlite', 'postgres', 'mysql', 'document', 'key-value', 'file', 'memory', 'api', 'unknown'])
export const PMO_DEPENDENCY_KINDS = Object.freeze(['reads', 'writes', 'references', 'derives', 'imports', 'exports'])
export const PMO_DEPENDENCY_BASES = Object.freeze(['observed', 'reviewed', 'hypothesis'])
export const PMO_PERSISTENCE_CONFIGURATION = Object.freeze({
  artifact: 'syntax-only metadata:persistence output (persistence extension version 1)',
  binding: 'scanEntities({ persistence }) at scan time in packages/pmo/src/node/highered-entities.js (step 6.1.53); never a committed file',
  report: 'packages/customer-onboarding/metadata/source-lock.json (persistence section)',
  command: 'npm --workspace @highered/customer-onboarding run metadata:check',
  production: 'unverified',
  credentials: 'none',
  introspection: 'none: HigherEd produces version 1 only',
})

const MISSING = ['omitted', 'null', 'either', 'unknown']
const CONFIDENCE = ['low', 'medium', 'high', 'unknown']
const pfail = () => { throw Error('Invalid persistence document') }
const pobject = (value, keys) => { if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) pfail() }
const ptext = (value, nullable = false) => { if (nullable && value === null) return; if (!safe(value)) pfail() }
const pid = value => { if (typeof value !== 'string' || !ID.test(value)) pfail() }
const plist = (value, check, max) => { if (!Array.isArray(value) || value.length > max) pfail(); value.forEach(check) }
const punique = values => { if (new Set(values).size !== values.length) pfail() }
const pbool = value => { if (value !== null && typeof value !== 'boolean') pfail() }
const pone = (value, allowed) => { if (!allowed.includes(value)) pfail() }
const PERSISTENCE_PATHS = () => [...Object.values(PMO_ENTITY_SOURCES), ...Object.values(PMO_PERSISTENCE_SOURCES)]

/** Host closed validation of a produced version 1 document, mirroring the upstream reader, plus the host rule that
 * evidence cites only the finite entity or persistence sources. `metadata` enables the referential checks. */
export const validatePmoPersistence = (value, metadata = null) => {
  pobject(value, ['extension', 'version', 'base', 'variants', 'dependencies', 'assessment'])
  if (value.extension !== PMO_PERSISTENCE_FORMAT.extension || value.version !== PMO_PERSISTENCE_FORMAT.version || JSON.stringify(value).length > PMO_PERSISTENCE_LIMITS.bytes) pfail()
  pobject(value.base, ['metadataIdentity'])
  if (!SHA.test(value.base.metadataIdentity)) pfail()
  const entityOf = new Map((metadata?.entities ?? []).map(entity => [entity.id, entity]))
  plist(value.variants, variant => {
    pobject(variant, ['entityId', 'owner', 'steward', 'backend', 'resource', 'layers', 'fields', 'indexes', 'migrations', 'serializers', 'evidence'])
    pid(variant.entityId); ptext(variant.owner, true); ptext(variant.steward, true); ptext(variant.resource, true); pone(variant.backend, PMO_PERSISTENCE_BACKENDS)
    const entity = metadata ? entityOf.get(variant.entityId) : null
    if (metadata && !entity) pfail()
    plist(variant.evidence, ev => {
      pobject(ev, ['id', 'path', 'line', 'endLine', 'symbol', 'sha256', 'revision', 'schemaVersion'])
      pid(ev.id); ptext(ev.symbol); ptext(ev.schemaVersion, true)
      if (!PERSISTENCE_PATHS().includes(ev.path) || !Number.isInteger(ev.line) || ev.line < 1 || !Number.isInteger(ev.endLine) || ev.endLine < ev.line || !SHA.test(ev.sha256) || (ev.revision !== null && !/^[a-f0-9]{40}$/.test(ev.revision))) pfail()
    }, PMO_PERSISTENCE_LIMITS.evidence)
    punique(variant.evidence.map(ev => ev.id))
    const refs = (list, required = true) => { plist(list, pid, 20); if ((required && !list.length) || list.some(ref => !variant.evidence.some(ev => ev.id === ref))) pfail() }
    plist(variant.layers, layer => {
      pobject(layer, ['kind', 'coverage', 'evidence', 'limitations'])
      pone(layer.kind, PMO_PERSISTENCE_LAYERS); pone(layer.coverage, ['complete', 'partial', 'not-recorded'])
      refs(layer.evidence, layer.coverage !== 'not-recorded'); plist(layer.limitations, item => ptext(item), PMO_PERSISTENCE_LIMITS.notes)
    }, PMO_PERSISTENCE_LIMITS.layers)
    punique(variant.layers.map(layer => layer.kind))
    const kinds = variant.layers.map(layer => layer.kind)
    plist(variant.fields, field => {
      pobject(field, ['fieldId', 'layer', 'required', 'nullable', 'missing', 'constraints', 'key', 'evidence'])
      pid(field.fieldId); pone(field.layer, kinds); pbool(field.required); pbool(field.nullable); pbool(field.key); pone(field.missing, MISSING)
      plist(field.constraints, item => ptext(item), 10); refs(field.evidence)
      if (entity && !entity.fields.some(item => item.id === field.fieldId)) pfail()
    }, PMO_PERSISTENCE_LIMITS.fields)
    punique(variant.fields.map(field => `${field.layer}/${field.fieldId}`))
    plist(variant.indexes, index => {
      pobject(index, ['id', 'name', 'columns', 'unique', 'layer', 'evidence'])
      pid(index.id); ptext(index.name); pbool(index.unique); pone(index.layer, kinds); refs(index.evidence)
      plist(index.columns, pid, 20); if (!index.columns.length || index.columns.some(column => !variant.fields.some(field => field.fieldId === column && field.layer === index.layer))) pfail()
    }, PMO_PERSISTENCE_LIMITS.indexes)
    punique(variant.indexes.map(index => index.id))
    plist(variant.migrations, migration => {
      pobject(migration, ['id', 'order', 'summary', 'evidence'])
      pid(migration.id); ptext(migration.summary); refs(migration.evidence)
      if (!Number.isInteger(migration.order) || migration.order < 1 || migration.order > 1000000) pfail()
    }, PMO_PERSISTENCE_LIMITS.migrations)
    if (variant.migrations.some((migration, i) => i && migration.order <= variant.migrations[i - 1].order)) pfail()
    punique(variant.migrations.map(migration => migration.id))
    plist(variant.serializers, serializer => {
      pobject(serializer, ['id', 'role', 'symbol', 'evidence'])
      pid(serializer.id); pone(serializer.role, ['serializer', 'reader', 'writer']); ptext(serializer.symbol); refs(serializer.evidence)
    }, PMO_PERSISTENCE_LIMITS.serializers)
    punique(variant.serializers.map(serializer => serializer.id))
  }, PMO_PERSISTENCE_LIMITS.variants)
  punique(value.variants.map(variant => variant.entityId))
  plist(value.dependencies, dependency => {
    pobject(dependency, ['id', 'from', 'to', 'kind', 'basis', 'fieldId', 'evidence'])
    pid(dependency.id); pid(dependency.from); pid(dependency.to); pone(dependency.kind, PMO_DEPENDENCY_KINDS); pone(dependency.basis, PMO_DEPENDENCY_BASES)
    if (dependency.fieldId !== null) pid(dependency.fieldId)
    plist(dependency.evidence, pid, 20)
    const source = value.variants.find(variant => variant.entityId === dependency.from)
    if (dependency.basis !== 'hypothesis' && (!source || !dependency.evidence.length)) pfail()
    if (dependency.evidence.some(ref => !source?.evidence.some(ev => ev.id === ref))) pfail()
    if (metadata) {
      const to = entityOf.get(dependency.to)
      if (!entityOf.has(dependency.from) || !to || (dependency.fieldId !== null && !to.fields.some(field => field.id === dependency.fieldId))) pfail()
    }
  }, PMO_PERSISTENCE_LIMITS.dependencies)
  punique(value.dependencies.map(dependency => dependency.id))
  pobject(value.assessment, ['rubricVersion', 'confidence', 'assumptions', 'unknowns'])
  ptext(value.assessment.rubricVersion, true); pone(value.assessment.confidence, CONFIDENCE)
  plist(value.assessment.assumptions, item => ptext(item), PMO_PERSISTENCE_LIMITS.notes); plist(value.assessment.unknowns, item => ptext(item), PMO_PERSISTENCE_LIMITS.notes)
  return structuredClone(value)
}

/** What one layer of one variant says about a field name, as the upstream reader answers it: present,
 * absent-in-layer (only a complete layer of a current variant) or unknown. Layers never vouch for each other. */
export const pmoPersistedFieldPresence = (metadata, persistence, entityId, layer, name) => {
  const entity = metadata?.entities?.find(item => item.id === entityId)
  if (!entity || !persistence || metadata.stale || metadata.coverage?.truncated || entity.stale || entity.conflict) return 'unknown'
  const variant = persistence.variants.find(item => item.entityId === entityId)
  const found = variant?.layers.find(item => item.kind === layer)
  if (!found) return 'unknown'
  const wanted = String(name).toLowerCase(), names = new Map(entity.fields.map(field => [field.id, field.name.toLowerCase()]))
  if (variant.fields.some(field => field.layer === layer && names.get(field.fieldId) === wanted)) return 'present'
  return found.coverage === 'complete' ? 'absent-in-layer' : 'unknown'
}
