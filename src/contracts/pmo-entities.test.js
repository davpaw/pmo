import test from 'node:test'
import assert from 'node:assert/strict'
import { PMO_ENTITY_SOURCES, PMO_ENTITY_BOUNDS, PMO_ENTITY_CONFIGURATION, publicMetadataText, pmoFieldPresence, governPmoEntityDeclarations, PMO_PERSISTENCE_SOURCES, PMO_PERSISTENCE_LIMITS, PMO_PERSISTENCE_CONFIGURATION, PMO_PERSISTENCE_FORMAT, validatePmoPersistence, pmoPersistedFieldPresence } from './pmo-entities.js'

test('finite public sources and future binding are explicit, with no new provider', () => {
  assert.equal(Object.keys(PMO_ENTITY_SOURCES).length, PMO_ENTITY_BOUNDS.files)
  assert.equal(PMO_ENTITY_CONFIGURATION.binding, 'packages/pmo/data/entities.json')
  assert.equal(PMO_ENTITY_CONFIGURATION.production, 'unverified')
  assert.equal(PMO_ENTITY_CONFIGURATION.credentials, 'none')
  for (const path of Object.values(PMO_ENTITY_SOURCES)) assert.doesNotMatch(path, /(?:^|\/)(?:data|fixtures|dist|public|node_modules)\//)
})

test('review boundary is bounded, value-free and snapshot-stale answers are unknown', () => {
  const metadata = { version: 1, entities: [], coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false } }
  assert.throws(() => governPmoEntityDeclarations({ metadata, bindings: [], declarations: Array(101).fill(null) }), /limit/)
  assert.throws(() => governPmoEntityDeclarations({ metadata, bindings: [], mode: 'production' }), /identity/)
  const result = governPmoEntityDeclarations({ metadata, bindings: [], declarations: [{ path: 'CANARY-PRIVATE', example: 'CANARY-ROW' }] })
  assert.equal(result.governance.declarations[0].status, 'unsupported')
  assert.doesNotMatch(JSON.stringify(result), /CANARY/)
  assert.equal(pmoFieldPresence({ ...metadata, stale: true, entities: [{ id: 's', fields: [{ name: 'id' }] }] }, 's', 'id'), 'unknown')
})
test('only a current complete variant permits scoped absence', () => {
  const entity = { id: 'students.csv', coverage: 'complete', fields: [{ name: 'student_id' }] }
  const snapshot = { entities: [entity], coverage: { truncated: false } }
  assert.equal(pmoFieldPresence(snapshot, entity.id, 'pronouns'), 'absent-in-variant')
  for (const coverage of ['partial', 'not-recorded']) {
    entity.coverage = coverage
    assert.equal(pmoFieldPresence(snapshot, entity.id, 'pronouns'), 'unknown')
  }
  entity.coverage = 'complete'
  for (const flag of ['stale', 'conflict']) { entity[flag] = true; assert.equal(pmoFieldPresence(snapshot, entity.id, 'student_id'), 'unknown'); delete entity[flag] }
  snapshot.coverage.truncated = true
  assert.equal(pmoFieldPresence(snapshot, entity.id, 'student_id'), 'unknown')
  snapshot.coverage.truncated = false
  snapshot.entities.push({ id: 'students.demo', coverage: 'partial', fields: [{ name: 'pronouns', required: false }] })
  assert.equal(pmoFieldPresence(snapshot, 'students.demo', 'pronouns'), 'present')
  assert.equal(pmoFieldPresence(snapshot, entity.id, 'pronouns'), 'absent-in-variant')
  assert.equal(pmoFieldPresence(snapshot, 'production', 'pronouns'), 'unknown')
})
test('metadata text rejects canary private values and controls', () => {
  for (const text of ['canary@example.invalid', 'secret=canary', 'Bearer canary', 'https://example.invalid', 'line\ncanary']) assert.throws(() => publicMetadataText(text))
  assert.equal(publicMetadataText('email'), 'email', 'field names are not record values')
})
// Persistence extension version 1 (6.1.52).
const sha = 'a'.repeat(64)
const ev = (id, path = PMO_PERSISTENCE_SOURCES.ddl) => ({ id, path, line: 1, endLine: 2, symbol: 'MIGRATIONS', sha256: sha, revision: null, schemaVersion: null })
const entityMeta = () => ({ version: 1, coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false }, entities: [{ id: 'students.csv', coverage: 'complete', fields: [{ id: 'student_id', name: 'student_id' }] }, { id: 'terms.csv', coverage: 'complete', fields: [{ id: 'term_code', name: 'term_code' }] }] })
const doc = () => ({
  extension: 'persistence', version: 1, base: { metadataIdentity: sha },
  variants: [{ entityId: 'students.csv', owner: '@highered/platform-server', steward: 'registrar', backend: 'key-value', resource: 'platform_kv records store',
    layers: [{ kind: 'import', coverage: 'complete', evidence: ['ddl'], limitations: [] }, { kind: 'physical-ddl', coverage: 'partial', evidence: ['ddl'], limitations: ['No entity field is a column.'] }],
    fields: [{ fieldId: 'student_id', layer: 'import', required: true, nullable: null, missing: 'unknown', constraints: [], key: true, evidence: ['ddl'] }],
    indexes: [], migrations: [{ id: 'migration.0001', order: 1, summary: 'Creates platform_kv', evidence: ['ddl'] }], serializers: [], evidence: [ev('ddl')] }],
  dependencies: [{ id: 'd1', from: 'students.csv', to: 'terms.csv', kind: 'references', basis: 'reviewed', fieldId: 'term_code', evidence: ['ddl'] }],
  assessment: { rubricVersion: 'entity-assessment-1', confidence: 'medium', assumptions: [], unknowns: ['Person persistence is unknown.'] },
})

test('persistence configuration is finite, version 1 only, and adds no credential or introspection', () => {
  assert.equal(Object.keys(PMO_PERSISTENCE_SOURCES).length, PMO_PERSISTENCE_LIMITS.files)
  assert.deepEqual(PMO_PERSISTENCE_FORMAT, { extension: 'persistence', version: 1 })
  assert.equal(PMO_PERSISTENCE_CONFIGURATION.credentials, 'none'); assert.equal(PMO_PERSISTENCE_CONFIGURATION.production, 'unverified')
  assert.match(PMO_PERSISTENCE_CONFIGURATION.introspection, /version 1 only/)
  for (const path of Object.values(PMO_PERSISTENCE_SOURCES)) { assert.match(path, /^packages\/platform-server\/src\/[a-z-]+\.js$/); assert.ok(!Object.values(PMO_ENTITY_SOURCES).includes(path)) }
  assert.deepEqual(validatePmoPersistence(doc(), entityMeta()), doc())
})

test('the persistence document is closed: versions, keys, paths, references, limits and private text are refused', () => {
  const bad = [
    d => { d.version = 2 }, d => { d.extra = 1 }, d => { d.variants[0].evidence[0].path = 'packages/pmo/data/plan.json' },
    d => { d.variants[0].fields[0].layer = 'payload' }, d => { d.variants[0].fields[0].evidence = ['nowhere'] },
    d => { d.variants[0].fields[0].fieldId = 'pronouns' }, d => { d.dependencies[0].to = 'person.csv' },
    d => { d.dependencies[0].evidence = [] }, d => { d.variants[0].resource = 'postgres://user:pw@db.invalid/x' },
    d => { d.variants[0].layers[0].limitations = ['contact private@example.invalid'] }, d => { d.variants[0].backend = 'oracle' },
    d => { d.variants[0].migrations.push({ id: 'migration.0000', order: 1, summary: 'Again', evidence: ['ddl'] }) },
    d => { d.variants = Array(PMO_PERSISTENCE_LIMITS.variants + 1).fill(d.variants[0]) },
    d => { d.variants[0].layers.push({ kind: 'import', coverage: 'partial', evidence: ['ddl'], limitations: [] }) },
  ]
  for (const change of bad) { const d = doc(); change(d); assert.throws(() => validatePmoPersistence(d, entityMeta()), /Invalid persistence document/) }
  const hypothesis = doc(); hypothesis.dependencies[0] = { ...hypothesis.dependencies[0], basis: 'hypothesis', evidence: [] }
  assert.doesNotThrow(() => validatePmoPersistence(hypothesis, entityMeta()), 'a hypothesis may have no evidence and is never proof')
})

test('a field is absent only in a complete layer of a current variant; physical columns never decide payload fields', () => {
  const meta = entityMeta(), d = doc()
  assert.equal(pmoPersistedFieldPresence(meta, d, 'students.csv', 'import', 'student_id'), 'present')
  assert.equal(pmoPersistedFieldPresence(meta, d, 'students.csv', 'import', 'pronouns'), 'absent-in-layer')
  assert.equal(pmoPersistedFieldPresence(meta, d, 'students.csv', 'physical-ddl', 'pronouns'), 'unknown')
  assert.equal(pmoPersistedFieldPresence(meta, d, 'students.csv', 'payload', 'pronouns'), 'unknown')
  assert.equal(pmoPersistedFieldPresence(meta, d, 'terms.csv', 'import', 'pronouns'), 'unknown', 'no variant')
  assert.equal(pmoPersistedFieldPresence(meta, null, 'students.csv', 'import', 'pronouns'), 'unknown', 'no document')
  meta.entities[0].conflict = true
  assert.equal(pmoPersistedFieldPresence(meta, d, 'students.csv', 'import', 'pronouns'), 'unknown')
})

test('v2 quarantine removes physical and security authority along with logical fields', () => {
  const metadata = { version: 2, entities: [{ id: 'students.csv', coverage: 'complete', fields: [{ id: 'id' }], evidence: [], relationships: [] }],
    physical: [{ id: 'students.table', entityId: 'students.csv', foreignKeys: [] }], security: [{ entityId: 'students.csv', fields: [{ fieldId: 'id' }] }],
    coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false } }
  const result = governPmoEntityDeclarations({ metadata, bindings: [], overlay: { config: { module: { settings: { entity: 'unsupported' } } } } })
  assert.deepEqual(result.metadata.physical, []); assert.deepEqual(result.metadata.security, [])
  assert.equal(result.metadata.entities[0].coverage, 'not-recorded')
  assert.deepEqual(result.metadata.entities[0].fields, [])
  assert.equal(metadata.physical.length, 1, 'input declarations are untouched')
})
