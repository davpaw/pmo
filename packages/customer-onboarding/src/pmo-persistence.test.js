import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { readPmoEntitySources, producePmoEntityMetadata } from './pmo-metadata.js'
import { producePmoPersistenceMetadata, pmoMetadataIdentity, PERSISTENCE_GAPS } from './pmo-persistence.js'
import { PMO_PERSISTENCE_SOURCES, PMO_ENTITY_SOURCES, PMO_PERSISTENCE_LIMITS, pmoPersistedFieldPresence, validatePmoPersistence } from '../../../src/contracts/pmo-entities.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const entitySources = readPmoEntitySources(root).sources
const persistenceSources = readPmoEntitySources(root, Object.values(PMO_PERSISTENCE_SOURCES)).sources
const { metadata } = producePmoEntityMetadata({ sources: entitySources })
const all = () => ({ ...entitySources, ...persistenceSources })
const produce = (change = {}, meta = metadata) => producePmoPersistenceMetadata({ sources: { ...all(), ...change }, metadata: meta })
const edit = (key, from, to) => {
  const path = PMO_PERSISTENCE_SOURCES[key]
  assert.ok(persistenceSources[path].includes(from), `fixture anchor in ${key}`)
  return { [path]: persistenceSources[path].replace(from, to) }
}
const students = result => result.persistence.variants.find(variant => variant.entityId === 'highered.students.csv')

test('the real sources give one closed, bound version 1 document for every delivered CSV entity', () => {
  const result = produce()
  assert.equal(result.report.status, 'current')
  assert.deepEqual(result.report.errors, [])
  assert.equal(result.persistence.version, 1)
  assert.equal(result.persistence.base.metadataIdentity, pmoMetadataIdentity(metadata))
  const delivered = metadata.entities.filter(entity => entity.id.endsWith('.csv') && entity.coverage === 'complete').map(entity => entity.id)
  assert.deepEqual(result.persistence.variants.map(variant => variant.entityId), delivered)
  assert.equal(delivered.length, 24)
  assert.doesNotThrow(() => validatePmoPersistence(result.persistence, metadata))
  for (const variant of result.persistence.variants) {
    assert.deepEqual(variant.layers.map(layer => [layer.kind, layer.coverage]), [['logical', 'complete'], ['import', 'complete'], ['payload', 'partial'], ['physical-ddl', 'partial']])
    assert.equal(variant.backend, 'key-value'); assert.equal(variant.owner, '@highered/platform-server')
    assert.ok(variant.evidence.every(ev => [...Object.values(PMO_ENTITY_SOURCES), ...Object.values(PMO_PERSISTENCE_SOURCES)].includes(ev.path)))
  }
  assert.deepEqual(result.report.gaps, [...PERSISTENCE_GAPS])
})

test('no Person, logical-only, demo or customer variant is described: their persistence stays unknown', () => {
  const result = produce()
  const ids = result.persistence.variants.map(variant => variant.entityId)
  assert.ok(!ids.some(id => /person|\.logical$|\.demo$/.test(id)))
  assert.match(result.report.gaps.join(' '), /No Person entity/)
  const customer = structuredClone(metadata)
  customer.entities.push({ ...structuredClone(metadata.entities.find(entity => entity.id === 'highered.students.csv')), id: 'highered.students.customer', override: null })
  const withCustomer = produce({}, customer)
  assert.ok(!withCustomer.persistence.variants.some(variant => variant.entityId === 'highered.students.customer'))
  assert.equal(pmoPersistedFieldPresence(customer, withCustomer.persistence, 'highered.students.customer', 'import', 'pronouns'), 'unknown')
})

test('the table and the payload never prove a field absent; only the complete import template does, for itself', () => {
  const result = produce()
  const presence = layer => pmoPersistedFieldPresence(metadata, result.persistence, 'highered.students.csv', layer, 'pronouns')
  assert.equal(presence('import'), 'absent-in-layer')
  assert.equal(presence('logical'), 'absent-in-layer')
  assert.equal(presence('payload'), 'unknown')
  assert.equal(presence('physical-ddl'), 'unknown')
  assert.equal(presence('customer'), 'unknown')
  assert.equal(pmoPersistedFieldPresence(metadata, result.persistence, 'highered.students.csv', 'payload', 'student_id'), 'present')
  assert.equal(pmoPersistedFieldPresence(metadata, result.persistence, 'highered.students.csv', 'physical-ddl', 'student_id'), 'unknown', 'no entity field is a column')
  assert.ok(!students(result).fields.some(field => field.layer === 'physical-ddl'))
  assert.match(students(result).layers.find(layer => layer.kind === 'physical-ddl').limitations[0], /prove no field present or absent/)
  for (const stale of [{ ...metadata, stale: true }, { ...metadata, coverage: { ...metadata.coverage, truncated: true } }]) {
    assert.equal(pmoPersistedFieldPresence(stale, result.persistence, 'highered.students.csv', 'import', 'pronouns'), 'unknown')
  }
})

test('optional pronouns test metadata cannot become delivered persistence', () => {
  const fixture = structuredClone(metadata)
  const entity = fixture.entities.find(item => item.id === 'highered.students.csv')
  entity.fields.push({ id: 'pronouns', name: 'pronouns', type: 'string', required: false, nullable: true, constraints: [], key: false, privacy: 'sensitive-schema', evidence: ['dictionary'] })
  const result = produce({}, fixture)
  assert.equal(result.persistence, null)
  assert.equal(result.report.status, 'unknown')
  assert.doesNotMatch(JSON.stringify(produce().persistence), /pronoun|gender/i)
})

test('a changed reviewed declaration makes the whole document unknown, never partly true', () => {
  const changes = [
    edit('importer', "const datasetKey = (entity) => `dataset-${entity.replaceAll('_', '-')}-v1`", "const datasetKey = (entity) => `dataset-${entity}-v2`"),
    edit('importer', 'createEnvelopeStore({ storage, keyFor: datasetKey', 'createEnvelopeStore({ ...options, storage, keyFor: datasetKey'),
    edit('envelope', 'storage.setItem(keyFor(collection), JSON.stringify(stamped))', 'storage.setItem(keyFor(collection), encode(stamped))'),
    edit('envelope', 'export const ENVELOPE_FORMAT = 1', 'export const ENVELOPE_FORMAT = 2'),
    edit('selector', "kind: url ? 'postgres' : 'file'", "kind: pick(url)"),
    edit('wiring', 'createImportStore({ storage: storage.records, audit, now })', 'createImportStore({ storage: storage.policy, audit, now })'),
    edit('ddl', '  PRIMARY KEY (store, key)', '  PRIMARY KEY (key)'),
    edit('ddl', 'CREATE TABLE IF NOT EXISTS platform_kv (', 'CREATE TABLE IF NOT EXISTS ${table} ('),
    edit('ddl', "id: '0001-platform-kv',", 'id: makeId(),'),
  ]
  for (const change of changes) {
    const result = produce(change)
    assert.equal(result.persistence, null, Object.keys(change)[0])
    assert.deepEqual(result.report.errors, ['Persistence declarations unsupported or changed; persistence unknown'])
  }
  const missing = all(); delete missing[PMO_PERSISTENCE_SOURCES.wiring]
  assert.equal(producePmoPersistenceMetadata({ sources: missing, metadata }).persistence, null)
  assert.equal(producePmoPersistenceMetadata({ sources: all(), metadata: { version: 1, entities: [], coverage: {} } }).persistence, null)
})

test('a reviewed DDL change is a visible fact change; unrelated edits change identities only', () => {
  const base = produce()
  const added = produce(edit('ddl', '  updated_at text NOT NULL,\n', '  updated_at text NOT NULL,\n  tenant text NOT NULL,\n'))
  assert.match(students(added).migrations[0].summary, /updated_at, tenant\)/)
  assert.equal(pmoPersistedFieldPresence(metadata, added.persistence, 'highered.students.csv', 'physical-ddl', 'pronouns'), 'unknown')
  const comment = produce(edit('wiring', 'createImportStore({ storage: storage.records, audit, now })', '/* reviewed */ createImportStore({ storage: storage.records, audit, now })'))
  assert.notEqual(students(comment).evidence.find(ev => ev.id === 'wiring').sha256, students(base).evidence.find(ev => ev.id === 'wiring').sha256)
  assert.deepEqual(students(comment).fields, students(base).fields)
})

test('privacy canaries in sources never reach the document or the report; bounds fail closed', () => {
  const canary = 'CANARY-private@example.invalid Bearer CANARY-token https://CANARY.invalid'
  const result = produce({
    ...edit('wiring', 'createImportStore({ storage: storage.records, audit, now })', `createImportStore({ storage: storage.records, audit, now }) // ${canary}`),
    ...edit('ddl', 'export const MIGRATIONS', `// ${canary}\nexport const MIGRATIONS`),
  })
  assert.equal(result.report.status, 'current')
  assert.doesNotMatch(JSON.stringify(result), /CANARY|example\.invalid|Bearer/)
  const leaky = produce(edit('ddl', 'CREATE TABLE IF NOT EXISTS platform_kv (', "CREATE TABLE IF NOT EXISTS platform_kv (\n  secret text NOT NULL,"))
  assert.doesNotMatch(JSON.stringify(leaky), /CANARY/)
  const big = produce({ [PMO_PERSISTENCE_SOURCES.wiring]: 'x'.repeat(PMO_PERSISTENCE_LIMITS.files * PMO_PERSISTENCE_LIMITS.bytes + 1) })
  assert.equal(big.persistence, null)
  assert.match(big.report.errors[0], /limit/)
  assert.doesNotMatch(JSON.stringify(produce().persistence), /[\w.+-]+@[\w-]+\.[a-z]|https?:|\/Users\/|tenant-/)
})

test('edges are reviewed dictionary relationships with evidence; consumers stay review scope', () => {
  const result = produce()
  assert.ok(result.persistence.dependencies.length > 0)
  for (const dependency of result.persistence.dependencies) {
    assert.equal(dependency.kind, 'references'); assert.equal(dependency.basis, 'reviewed'); assert.deepEqual(dependency.evidence, ['dictionary'])
  }
  assert.deepEqual(result.persistence.dependencies.filter(d => d.from === 'highered.students.csv').map(d => [d.to, d.fieldId]), [['highered.programs.csv', 'program_code'], ['highered.terms.csv', 'term_code']])
  assert.match(result.persistence.assessment.assumptions.join(' '), /not proof that a module reads a field/)
  assert.ok(result.persistence.assessment.unknowns.length >= 4, 'unknowns are listed, never zero')
})
