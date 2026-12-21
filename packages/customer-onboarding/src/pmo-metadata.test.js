import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, mkdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { PMO_ENTITY_SOURCES as P, PMO_ENTITY_BOUNDS, pmoFieldPresence } from '../../../src/contracts/pmo-entities.js'
import { metadataSyntax } from './metadata-syntax.js'
import { producePmoEntityMetadata, readPmoEntitySources, validateProducedMetadata, readDictionaryMetadata } from './pmo-metadata.js'
import { dictionaryMetadata, dictionaryMetadataText, dictionaryEntityLine } from './dictionary-metadata.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const sources = Object.fromEntries(Object.values(P).map(path => [path, readFileSync(join(root, path), 'utf8')]))
const produce = (changes = {}) => producePmoEntityMetadata({ sources: { ...sources, ...changes } })
const baseline = produce()

test('the generated dictionary file is exactly the delivered dictionary, read as data', () => {
  assert.equal(sources[P.dictionary], dictionaryMetadataText(), 'run node packages/customer-onboarding/scripts/pmo-metadata.mjs dictionary > packages/customer-onboarding/metadata/delivered-dictionary.json')
  assert.deepEqual(readDictionaryMetadata(sources[P.dictionary]), dictionaryMetadata())
  assert.doesNotMatch(sources[P.dictionary], /vault:|keyRef|"description":|"mask":/)
})

test('every entity and edge drawn with fields comes from the data dictionary, with its owner and classes', () => {
  const dictionary = dictionaryMetadata()
  const drawn = baseline.metadata.entities.filter(entity => entity.fields.length || entity.relationships.length)
  assert.deepEqual(drawn.filter(entity => entity.evidenceClass !== 'demo').map(entity => entity.id).sort(), dictionary.entities.map(entity => `highered.${entity.id}.csv`).sort())
  const edges = metadata => metadata.entities.flatMap(entity => entity.relationships.map(rel => `${entity.id}.${rel.field} -> ${rel.target}.${rel.targetField} ${rel.cardinality}`)).sort()
  assert.deepEqual(edges(baseline.metadata), dictionary.entities.flatMap(entity => entity.relationships.map(rel => `highered.${entity.id}.csv.${rel.keys[0].attribute} -> highered.${rel.to}.csv.${rel.keys[0].targetAttribute} many-to-one`)).sort())
  for (const defined of dictionary.entities) {
    const entity = baseline.metadata.entities.find(item => item.id === `highered.${defined.id}.csv`)
    assert.equal(entity.name, defined.title); assert.equal(entity.steward, defined.owner); assert.equal(entity.privacy, defined.privacy)
    assert.deepEqual(entity.fields.map(field => ({ name: field.name, type: field.type, required: field.required, key: field.key, privacy: field.privacy })), defined.attributes.map(attribute => ({ name: attribute.name, type: attribute.type, required: attribute.cardinality === 'one', key: defined.businessKeys.includes(attribute.name), privacy: attribute.privacy })))
    const ev = entity.evidence.find(item => item.id === 'dictionary')
    assert.equal(ev.line, dictionaryEntityLine(sources[P.dictionary], defined.id)); assert.ok(entity.fields.every(field => field.evidence[0] === 'dictionary'))
  }
  // A changed dictionary changes the diagram: an edge removed there is removed here.
  const fewer = structuredClone(dictionary); fewer.entities.find(entity => entity.id === 'holds').relationships = []
  assert.ok(!edges(produce({ [P.dictionary]: dictionaryMetadataText(fewer) }).metadata).some(edge => edge.startsWith('highered.holds.csv')))
})

test('entities other sources know of and the dictionary does not are gaps, not drawn as defined', () => {
  const supply = metadataSyntax(sources[P.supply]).declaration('ENTITY_SUPPLY').value
  const defined = new Set(dictionaryMetadata().entities.map(entity => entity.id))
  assert.deepEqual(baseline.report.dictionaryGaps, Object.keys(supply).filter(id => !defined.has(id)).sort())
  assert.ok(baseline.report.dictionaryGaps.length > 0)
  for (const id of baseline.report.dictionaryGaps) {
    const entity = baseline.metadata.entities.find(item => item.id === `highered.${id}.logical`)
    assert.equal(entity.coverage, 'not-recorded'); assert.match(entity.variant, /Not in the HigherEd data dictionary/)
    assert.deepEqual([entity.fields, entity.relationships], [[], []])
  }
  // An entity the dictionary drops becomes a gap; a dictionary that disagrees with its import template fails closed.
  const fewer = structuredClone(dictionaryMetadata()); fewer.entities = fewer.entities.filter(entity => entity.id !== 'holds')
  fewer.entities.forEach(entity => { entity.relationships = entity.relationships.filter(rel => rel.to !== 'holds') })
  assert.ok(produce({ [P.dictionary]: dictionaryMetadataText(fewer) }).report.dictionaryGaps.includes('holds'))
  const renamed = structuredClone(dictionaryMetadata()); renamed.entities.find(entity => entity.id === 'holds').attributes[0].name = 'hold_ref'
  assert.equal(produce({ [P.dictionary]: dictionaryMetadataText(renamed) }).metadata.entities.length, 0)
  for (const bad of ['{"version":1,"entities":[{"id":"x","code":"run()"}]}', 'not json', '{"version":3,"entities":[]}']) assert.equal(produce({ [P.dictionary]: bad }).metadata.entities.length, 0)
})

test('exact descriptor-to-public-contract comparison covers every schema, constraint and key', () => {
  const catalogFields = metadataSyntax(sources[P.catalog]).declaration('CATALOG_IMPORT_FIELDS').value
  const syntax = metadataSyntax(sources[P.templates], { catalogFields })
  const entities = syntax.declaration('ENTITIES').value, references = syntax.declaration('REFERENCES').value
  for (const [id, definition] of Object.entries(entities)) {
    const entity = baseline.metadata.entities.find(item => item.id === `highered.${id}.csv`)
    assert.equal(entity.name, definition.title)
    assert.deepEqual(entity.fields.map(field => ({ id: field.id, required: field.required, key: field.key, constraints: field.constraints })), definition.columns.map(column => ({ id: column.id, required: column.required, key: definition.key.includes(column.id), constraints: [...(column.min !== undefined ? [`min: ${column.min}`] : []), ...(column.oneOf ? [`oneOf: ${column.oneOf.join(', ')}`] : [])] })))
    // The template's references agree with the dictionary's edges; they are kept as a reference only.
    assert.deepEqual(entity.relationships.map(rel => ({ column: rel.field, entity: rel.target.replace(/^highered\./, '').replace(/\.csv$/, ''), targetColumn: rel.targetField })), JSON.parse(JSON.stringify(references[id] ?? [])))
    if (references[id]?.length) assert.ok(entity.evidence.some(ev => ev.id === 'references'))
    assert.deepEqual(entity.fields.filter(field => field.key).map(field => field.id), definition.key)
  }
  const supply = metadataSyntax(sources[P.supply]).declaration('ENTITY_SUPPLY').value
  for (const [id, how] of Object.entries(supply)) {
    const entity = baseline.metadata.entities.find(item => item.id === `highered.${id}.${id in entities ? 'csv' : 'logical'}`)
    assert.equal(entity.supply, how.kind); assert.equal(entity.sourceSystem, how.source)
    if (!(id in entities)) assert.equal(entity.steward, how.owner)
  }
})

test('all imports and logical supplies remain separate; Students is exactly seven import columns', () => {
  assert.equal(baseline.metadata.entities.length, 37)
  assert.equal(baseline.metadata.entities.filter(entity => entity.evidenceClass === 'import').length, 26)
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
    assert.ok(entity.fields.every(field => field.nullable === null && (entity.evidenceClass === 'import' ? field.privacy !== 'unknown' : field.privacy === 'unknown')))
    assert.ok(entity.relationships.every(rel => rel.cardinality === 'many-to-one'))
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
  assert.equal(changed.metadata.entities.length, 37)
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
  assert.equal(harmless.metadata.entities.length, 37)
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
test('v2 physical layouts and security facts follow the dictionary without defaults or key references', async () => {
  const { resolveStorage, resolveEntity, effectiveSecurity } = await import('../../../src/contracts/data-dictionary.js')
  const { deliveredDictionary } = await import('./delivered-dictionary.js')
  const dictionary = deliveredDictionary(), metadata = baseline.metadata
  assert.equal(metadata.version, 2)
  assert.equal(metadata.physical.length, 52)
  assert.equal(metadata.security.length, 26)
  for (const defined of dictionary.entities) {
    const storage = resolveStorage(dictionary, defined.id), resolved = resolveEntity(dictionary, defined.id).entity
    const table = metadata.physical.find(binding => binding.id === `highered.${defined.id}.table`)
    assert.deepEqual(table.columns.map(column => [column.name, column.type, column.nullable]), storage.relational.columns.map(column => [column.column, column.sqlType, column.nullable]))
    assert.deepEqual(table.primaryKey, storage.relational.primaryKey)
    assert.deepEqual(table.foreignKeys.map(key => [key.id, key.columns, key.target, key.targetColumns]), storage.relational.foreignKeys.map(key => [key.name, key.columns, `highered.${key.references.entity}.table`, key.references.columns]))
    const csv = metadata.physical.find(binding => binding.id === `highered.${defined.id}.file`)
    assert.deepEqual(csv.primaryKey, []); assert.deepEqual(csv.foreignKeys, [])
    assert.equal(csv.csv.encoding, 'UTF-8'); assert.deepEqual(csv.columns.map(column => column.name), storage.csv.columns.map(column => column.column))
    const security = metadata.security.find(entry => entry.entityId === table.entityId)
    assert.equal(security.owner, effectiveSecurity(resolved).owner)
    assert.equal(security.atRestRequired, effectiveSecurity(resolved).encryptionAtRest.required)
    assert.deepEqual(security.fields.map(field => field.protection), resolved.attributes.map(attribute => attribute.protection?.kind ?? 'none'))
    assert.ok(table.evidence.includes('dictionary') && security.evidence.includes('dictionary'))
  }
  assert.doesNotMatch(JSON.stringify(metadata), /keyRef|vault:|"default"|"algorithm"|"unmaskedFor"/)
})

test('physical dictionary data fails closed on private properties, invalid owners, columns or targets', () => {
  for (const change of [
    d => { d.entities[0].physical[0].columns[0].default = 'CANARY-ROW' },
    d => { d.entities[0].security.keyRef = 'CANARY-KEY' },
    d => { d.entities[0].security.owner = 'https://private.invalid/key' },
    d => { d.entities[0].physical[0].columns[0].fieldId = 'missing' },
    d => { d.entities[0].physical[0].primaryKey = ['missing'] },
    d => { d.entities[0].physical[0].foreignKeys = [{ id: 'bad', columns: ['term_code'], target: 'missing', targetColumns: ['id'] }] },
    d => { d.entities[0].physical[0].columns[0].type = "text DEFAULT 'CANARY'" },
  ]) {
    const dictionary = structuredClone(dictionaryMetadata()); change(dictionary)
    const result = produce({ [P.dictionary]: dictionaryMetadataText(dictionary) })
    assert.equal(result.metadata.entities.length, 0)
    assert.doesNotMatch(JSON.stringify(result), /CANARY|private.invalid/)
  }
})
