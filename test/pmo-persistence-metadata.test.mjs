// Step 6.1.52: HigherEd persistence provenance, checked against an independent oracle written by reading the sources by
// hand (templates.js students, postgres-storage.js MIGRATIONS, data-import.js datasetKey, api.js wiring), not by running
// the producer. Run: node --test src/contracts/pmo-entities.test.js test/pmo-persistence-metadata.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readPmoEntitySources, producePmoEntityMetadata } from '../packages/customer-onboarding/src/pmo-metadata.js'
import { producePmoPersistenceMetadata, pmoMetadataIdentity } from '../packages/customer-onboarding/src/pmo-persistence.js'
import { entityMetadataSetup } from '../packages/setup-orchestrator/src/entity-metadata.js'
import { PMO_PERSISTENCE_SOURCES, pmoPersistedFieldPresence, validatePmoPersistence } from '../src/contracts/pmo-entities.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const ORACLE = Object.freeze({
  students: ['student_id', 'first_name', 'last_name', 'email', 'program_code', 'term_code', 'status'],
  key: 'dataset-students-v1',
  table: 'platform_kv',
  columns: ['store', 'key', 'value', 'version', 'updated_at'],
  primaryKey: ['store', 'key'],
  migration: 'migration.0001-platform-kv',
  studentEdges: [['highered.programs.csv', 'program_code'], ['highered.terms.csv', 'term_code']],
})
const sources = { ...readPmoEntitySources(root).sources, ...readPmoEntitySources(root, Object.values(PMO_PERSISTENCE_SOURCES)).sources }
const { metadata } = producePmoEntityMetadata({ sources })
const result = producePmoPersistenceMetadata({ sources, metadata })
const students = result.persistence.variants.find(variant => variant.entityId === 'highered.students.csv')

test('real Students persistence matches the hand-read source oracle, layer by layer', () => {
  assert.equal(result.report.status, 'current')
  for (const layer of ['logical', 'import', 'payload']) assert.deepEqual(students.fields.filter(field => field.layer === layer).map(field => field.fieldId), ORACLE.students, layer)
  assert.equal(students.resource, `${ORACLE.table} records store, key ${ORACLE.key}`)
  assert.equal(students.migrations[0].id, ORACLE.migration)
  assert.equal(students.migrations[0].summary, `Creates ${ORACLE.table} (${ORACLE.columns.join(', ')}), primary key (${ORACLE.primaryKey.join(', ')})`)
  assert.deepEqual(students.indexes.map(index => [index.layer, index.columns, index.unique]), [['payload', ['student_id'], true]])
  assert.deepEqual(result.persistence.dependencies.filter(d => d.from === students.entityId).map(d => [d.to, d.fieldId]), ORACLE.studentEdges)
  // The oracle columns are not entity fields: none of them is described as a Students field in any layer.
  assert.ok(!students.fields.some(field => ['store', 'value', 'version', 'updated_at'].includes(field.fieldId)))
})

test('transfer-credit and program-requirement persistence matches independent import oracles', () => {
  // Read from the approved templates/references, not from the producer under test.
  const oracles = [
    { id: 'highered.transfer_credits.csv', fields: ['student_id', 'transfer_id', 'institution', 'credits', 'status', 'received_date'], key: ['student_id', 'transfer_id'], target: 'highered.students.csv', reference: 'student_id' },
    { id: 'highered.program_requirements.csv', fields: ['program_code', 'requirement_code', 'kind', 'credits_needed', 'courses_needed'], key: ['program_code', 'requirement_code'], target: 'highered.programs.csv', reference: 'program_code' },
  ]
  for (const oracle of oracles) {
    const variant = result.persistence.variants.find(item => item.entityId === oracle.id)
    assert.ok(variant, oracle.id)
    for (const layer of ['logical', 'import', 'payload']) assert.deepEqual(variant.fields.filter(field => field.layer === layer).map(field => field.fieldId), oracle.fields, `${oracle.id} ${layer}`)
    assert.deepEqual(variant.indexes.map(index => [index.layer, index.columns, index.unique]), [['payload', oracle.key, true]], oracle.id)
    assert.deepEqual(result.persistence.dependencies.filter(link => link.from === oracle.id).map(link => [link.to, link.fieldId]), [[oracle.target, oracle.reference]], oracle.id)
    assert.equal(pmoPersistedFieldPresence(metadata, result.persistence, oracle.id, 'physical-ddl', oracle.reference), 'unknown', oracle.id)
  }
})

test('serialized payload fields and SQL columns stay apart; pronouns is absent only from the import template', () => {
  const presence = (layer, name) => pmoPersistedFieldPresence(metadata, result.persistence, students.entityId, layer, name)
  assert.equal(presence('import', 'pronouns'), 'absent-in-layer')
  assert.equal(presence('payload', 'pronouns'), 'unknown')
  assert.equal(presence('physical-ddl', 'pronouns'), 'unknown')
  for (const column of ORACLE.columns) assert.equal(presence('payload', column), 'unknown', `${column} is a table column, not a payload field`)
  assert.equal(presence('physical-ddl', 'student_id'), 'unknown')
  assert.equal(presence('payload', 'student_id'), 'present')
  assert.ok(!result.persistence.variants.some(variant => /person/i.test(variant.entityId)))
  assert.match(result.persistence.assessment.unknowns.join(' '), /No Person entity.*unknown/)
  assert.match(result.persistence.assessment.unknowns.join(' '), /Deployment is unverified/)
})

test('the document is bound to the exact metadata and stays valid against it', () => {
  assert.equal(result.persistence.base.metadataIdentity, createHash('sha256').update(JSON.stringify(metadata)).digest('hex'))
  assert.doesNotThrow(() => validatePmoPersistence(result.persistence, metadata))
  const stamped = structuredClone(metadata); stamped.entities[0].evidence[0].revision = 'f'.repeat(40)
  assert.notEqual(pmoMetadataIdentity(stamped), result.persistence.base.metadataIdentity, 'stamped revisions need a rebind at scan time (6.1.53)')
  assert.equal(producePmoPersistenceMetadata({ sources, metadata: stamped }).persistence.base.metadataIdentity, pmoMetadataIdentity(stamped))
})

test('the CLI prints the same document, the lock check passes, and nothing is written', () => {
  const run = mode => execFileSync(process.execPath, ['packages/customer-onboarding/scripts/pmo-metadata.mjs', mode], { cwd: root, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(run('persistence')), result.persistence)
  assert.match(run('check'), /persistence source hashes/)
  const lock = JSON.parse(readFileSync(new URL('../packages/customer-onboarding/metadata/source-lock.json', import.meta.url), 'utf8'))
  assert.equal(lock.persistence.variants, 26)
  assert.deepEqual(lock.persistence.sources.map(source => source.path), Object.values(PMO_PERSISTENCE_SOURCES))
  assert.ok(lock.persistence.sources.every(source => !('sha256' in source) && !('revision' in source)), 'the persistence lock is semantic')
  for (const path of ['packages/customer-onboarding/scripts/pmo-metadata.mjs', 'packages/customer-onboarding/src/pmo-persistence.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), /writeFile|appendFile|createWriteStream|\bpg\b|HIGHERED_DATABASE_URL|process\.env/)
  }
})

test('setup and the producer name the same finite sources', () => {
  assert.deepEqual(entityMetadataSetup().persistence.sources, result.report.sources.map(source => source.path))
  assert.deepEqual(entityMetadataSetup().persistence.credentials, [])
})
