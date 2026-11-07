import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, mkdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { PMO_ENTITY_SOURCES as P, PMO_ENTITY_BOUNDS, pmoFieldPresence } from '../../../src/contracts/pmo-entities.js'
import { metadataSyntax } from './metadata-syntax.js'
import { producePmoEntityMetadata, readPmoEntitySources, validateProducedMetadata } from './pmo-metadata.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const sources = Object.fromEntries(Object.values(P).map(path => [path, readFileSync(join(root, path), 'utf8')]))
const produce = (changes = {}) => producePmoEntityMetadata({ sources: { ...sources, ...changes } })
const baseline = produce()

test('exact descriptor-to-public-contract comparison covers every schema, constraint, key and reference', () => {
  const catalogFields = metadataSyntax(sources[P.catalog]).declaration('CATALOG_IMPORT_FIELDS').value
  const syntax = metadataSyntax(sources[P.templates], { catalogFields })
  const entities = syntax.declaration('ENTITIES').value, references = syntax.declaration('REFERENCES').value
  for (const [id, definition] of Object.entries(entities)) {
    const entity = baseline.metadata.entities.find(item => item.id === `highered.${id}.csv`)
    assert.equal(entity.name, definition.title)
    assert.deepEqual(entity.fields.map(field => ({ id: field.id, type: field.type, required: field.required, key: field.key, constraints: field.constraints })), definition.columns.map(column => ({ id: column.id, type: column.type, required: column.required, key: definition.key.includes(column.id), constraints: [...(column.min !== undefined ? [`min: ${column.min}`] : []), ...(column.oneOf ? [`oneOf: ${column.oneOf.join(', ')}`] : [])] })))
    assert.deepEqual(entity.relationships.map(rel => ({ column: rel.field, entity: rel.target.replace(/^highered\./, '').replace(/\.csv$/, ''), targetColumn: rel.targetField })), JSON.parse(JSON.stringify(references[id] ?? [])))
    assert.deepEqual(entity.fields.filter(field => field.key).map(field => field.id), definition.key)
  }
  const supply = metadataSyntax(sources[P.supply]).declaration('ENTITY_SUPPLY').value
  for (const [id, how] of Object.entries(supply)) {
    const entity = baseline.metadata.entities.find(item => item.id === `highered.${id}.${id in entities ? 'csv' : 'logical'}`)
    assert.equal(entity.supply, how.kind); assert.equal(entity.steward, how.owner); assert.equal(entity.sourceSystem, how.source)
  }
})

test('all imports and logical supplies remain separate; Students is exactly seven import columns', () => {
  assert.equal(baseline.metadata.entities.length, 33)
  assert.equal(baseline.metadata.entities.filter(entity => entity.evidenceClass === 'import').length, 22)
  const students = baseline.metadata.entities.find(entity => entity.id === 'highered.students.csv')
  assert.deepEqual(students.fields.map(field => field.name), ['student_id', 'first_name', 'last_name', 'email', 'program_code', 'term_code', 'status'])
  assert.equal(pmoFieldPresence(baseline.metadata, students.id, 'pronouns'), 'absent-in-variant')
  for (const id of ['degree_requirements', 'prerequisites', 'attendance', 'tax_documents']) {
    const entity = baseline.metadata.entities.find(entity => entity.id === `highered.${id}.logical`)
    assert.equal(entity.coverage, 'not-recorded'); assert.equal(entity.schemaOwner, null)
    assert.equal(pmoFieldPresence(baseline.metadata, entity.id, 'pronouns'), 'unknown')
  }
  assert.equal(baseline.report.production, 'unverified')
  const demo = baseline.metadata.entities.find(entity => entity.id === 'highered.students.demo')
  assert.equal(demo.coverage, 'partial'); assert.equal(pmoFieldPresence(baseline.metadata, demo.id, 'pronouns'), 'unknown')
  assert.ok(demo.fields.some(field => field.id === 'name'))
  assert.ok(demo.fields.every(field => field.type === null && field.required === null))
})

test('every field and edge has reachable genuine source evidence; courses retain both sources', () => {
  for (const entity of baseline.metadata.entities) {
    for (const ev of entity.evidence) {
      assert.equal(ev.sha256, createHash('sha256').update(sources[ev.path]).digest('hex'))
      assert.equal(ev.revision, null); assert.equal(ev.schemaVersion, null)
      assert.ok(ev.line >= 1 && ev.endLine >= ev.line && ev.endLine <= sources[ev.path].split('\n').length)
    }
    for (const item of [...entity.fields, ...entity.relationships]) for (const id of item.evidence) assert.ok(entity.evidence.some(ev => ev.id === id))
    assert.ok(entity.fields.every(field => field.nullable === null && field.privacy === 'unknown'))
    assert.ok(entity.relationships.every(rel => rel.cardinality === null))
  }
  const courses = baseline.metadata.entities.find(entity => entity.id === 'highered.courses.csv')
  for (const field of courses.fields) {
    const paths = field.evidence.map(id => courses.evidence.find(ev => ev.id === id).path)
    assert.ok(paths.includes(P.templates) && paths.includes(P.catalog))
  }
  assert.equal(validateProducedMetadata(baseline.metadata), baseline.metadata)
})

test('consumers join API namespace to real module/workspace/package, not stewardship', () => {
  assert.ok(baseline.report.mappings.length > 100)
  assert.ok(baseline.report.mappings.every(mapping => mapping.module && mapping.package && mapping.workspace))
  // Independent public JSON catalog oracle: never import/evaluate domain code.
  const catalog = JSON.parse(readFileSync(join(root, 'packages/pmo/data/catalog.generated.json'), 'utf8'))
  for (const mapping of baseline.report.mappings) {
    const capability = catalog.capabilities.find(item => item.id === mapping.unit)
    assert.ok(capability, mapping.unit)
    const module = catalog.modules.find(item => item.id === capability.module)
    assert.ok(module, mapping.unit)
    assert.equal(module.name, mapping.package)
    assert.equal(module.gateway.domainId, mapping.module)
    assert.equal(module.gateway.workspaceId, mapping.workspace)
  }
  const records = baseline.report.mappings.find(mapping => mapping.unit === 'highered.records.transcript' && mapping.entityId === 'highered.students.csv')
  assert.equal(records.module, 'records'); assert.equal(records.package, '@highered/student-records'); assert.equal(records.steward, 'registrar')
  const identity = baseline.report.mappings.find(mapping => mapping.unit === 'highered.identity.credential-status')
  assert.equal(identity.module, 'student-id'); assert.equal(identity.workspace, 'student-id')
  const changed = produce({ [P.registry]: sources[P.registry].replace("MODULE('records', 'records', 'records'", "MODULE('records', 'records', 'unmapped'") })
  assert.ok(changed.metadata.coverage.unresolved > 0)
  assert.ok(changed.report.mappings.some(mapping => mapping.unit === 'highered.records.transcript' && mapping.module === null))
})

test('deterministic output, source comments change identity but never leak comments', () => {
  assert.deepEqual(produce(), baseline)
  const changed = produce({ [P.templates]: '// Safe changed source comment\n' + sources[P.templates] })
  assert.equal(changed.metadata.entities.length, 33)
  assert.notDeepEqual(changed.metadata, baseline.metadata)
  const before = baseline.metadata.entities.find(entity => entity.id === 'highered.students.csv')
  const after = changed.metadata.entities.find(entity => entity.id === before.id)
  assert.deepEqual(after.fields, before.fields)
  assert.equal(after.evidence.find(ev => ev.id === 'template').line, before.evidence.find(ev => ev.id === 'template').line + 1)
  assert.doesNotMatch(JSON.stringify(changed), /Safe changed source comment/)
})

test('partial, unsupported dynamic, constructor drift, conflicts and limits never claim absence', () => {
  for (const source of [sources[P.templates].slice(0, 1900), sources[P.templates].replace("col('student_id', 'string', true)", "arbitraryApplicationCall()"), sources[P.templates].replace('({ id, type, required, ...limits })', '({ id, type, required: true, ...limits })'), sources[P.templates].replace("terms: { wave", "terms: {}, terms: { wave"), sources[P.templates].replace('export const API_FEEDS', '.dynamic()\nexport const API_FEEDS')]) {
    const result = produce({ [P.templates]: source })
    assert.equal(result.metadata.entities.length, 0)
    assert.equal(pmoFieldPresence(result.metadata, 'highered.students.csv', 'pronouns'), 'unknown')
    assert.doesNotMatch(JSON.stringify(result), /arbitraryApplicationCall/)
  }
  const oversized = produce({ [P.templates]: ' '.repeat(PMO_ENTITY_BOUNDS.fileBytes + 1) })
  assert.equal(oversized.metadata.coverage.truncated, true)
})

test('canary rows/examples/defaults/secrets and executable calls are not transmitted or run', () => {
  const canary = 'canary@example.invalid'
  const harmless = produce({ [P.templates]: sources[P.templates] + `\n// ${canary}\nconst hiddenRow = { email: '${canary}' }\nthrow Error('MUST_NOT_RUN')\n` })
  assert.equal(harmless.metadata.entities.length, 33)
  assert.doesNotMatch(JSON.stringify(harmless), /canary|MUST_NOT_RUN/)
  for (const key of ['example', 'default', 'rows', 'secret']) {
    const invalid = produce({ [P.templates]: sources[P.templates].replace("col('first_name', 'string', true)", `col('first_name', 'string', true, { ${key}: '${canary}' })`) })
    assert.equal(invalid.metadata.entities.length, 0)
    assert.doesNotMatch(JSON.stringify(invalid), /canary/)
  }
  const unsafe = produce({ [P.supply]: sources[P.supply].replace("'registrar'", "'secret=canary'") })
  assert.equal(unsafe.metadata.entities.length, 0); assert.doesNotMatch(JSON.stringify(unsafe), /secret=canary/)
  assert.throws(() => metadataSyntax('const A = eval("anything")').declaration('A'))
})

test('source reader does not follow symlinked public paths', () => {
  const directory = mkdtempSync(join(tmpdir(), 'highered-entity-boundary-'))
  mkdirSync(join(directory, 'packages'))
  symlinkSync(join(root, 'packages/customer-onboarding'), join(directory, 'packages/customer-onboarding'))
  assert.throws(() => readPmoEntitySources(directory), /symlink/)
})