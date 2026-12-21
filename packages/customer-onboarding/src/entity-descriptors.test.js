import test from 'node:test'
import assert from 'node:assert/strict'
import { ENTITIES, TEMPLATE_VERSION as TEMPLATES_VERSION } from './templates.js'
import { ENTITY_SUPPLY } from './beta-entities.js'
import { COLUMN_METADATA, ENTITY_SUMMARY, ENTITY_TRAITS, STORE_ENVELOPE, TEMPLATE_VERSION, describeAllEntities, describeEntity, effectiveDatesFor, labelFor, publicDescription } from './entity-descriptors.js'
import { readFileSync } from 'node:fs'
import { RECORD_ENVELOPE, expectsVocabulary, validateEntityDesign } from '../../../src/contracts/entity-design.js'
import { COLUMN_VOCABULARIES, resolveVocabulary } from '../../../src/contracts/vocabularies.js'

const all = describeAllEntities()
const columns = all.flatMap((entity) => entity.fields.map((field) => ({ entity: entity.id, ...field })))

test('every entity meets the entity design standard: 22 entities, every column described, none missing a required item', () => {
  assert.equal(all.length, 26)
  assert.equal(columns.length, Object.values(ENTITIES).reduce((sum, entity) => sum + entity.columns.length, 0))
  for (const entity of all) {
    const result = validateEntityDesign(entity)
    assert.deepEqual(result.errors, [], `${entity.id}: ${result.errors.map((item) => `${item.path} ${item.item}`).join('; ')}`)
    assert.equal(result.ok, true)
  }
})

test('the descriptors cover exactly the template columns: nothing described that is not a column, no column left out', () => {
  const described = Object.keys(COLUMN_METADATA).sort()
  const real = Object.entries(ENTITIES).flatMap(([id, entity]) => entity.columns.map((column) => `${id}.${column.id}`)).sort()
  assert.deepEqual(described, real)
  assert.deepEqual(Object.keys(ENTITY_TRAITS).sort(), Object.keys(ENTITIES).sort())
  assert.deepEqual(Object.keys(ENTITY_SUMMARY).sort(), Object.keys(ENTITIES).sort())
  for (const entity of all) assert.deepEqual(entity.fields.map((field) => field.id), ENTITIES[entity.id].columns.map((column) => column.id), entity.id)
})

test('owner, source and supply come from the supply declarations, and the business keys from the templates', () => {
  for (const entity of all) {
    assert.equal(entity.owner, ENTITY_SUPPLY[entity.id].owner)
    assert.equal(entity.source, ENTITY_SUPPLY[entity.id].source)
    assert.equal(entity.supply, ENTITY_SUPPLY[entity.id].kind)
    assert.deepEqual(entity.businessKeys, ENTITIES[entity.id].key)
  }
})

test('every description is plain, short and safe to show publicly, and every label is readable', () => {
  for (const field of columns) {
    assert.equal(publicDescription(field.description), true, `${field.entity}.${field.id}`)
    assert.ok(field.label.length > 1 && !field.label.includes('_'), field.label)
  }
  for (const [id, text] of Object.entries(ENTITY_SUMMARY)) assert.equal(publicDescription(text), true, id)
  assert.equal(publicDescription('the private record'), false)
  assert.equal(publicDescription('written by a@b.example'), false)
  assert.equal(labelFor('last_name'), 'Last name')
  assert.equal(labelFor('student_id'), 'Student ID')
  assert.equal(labelFor('gpa'), 'GPA')
})

test('classification is consistent: nothing about a person is public, and a field about a person marks the entity', () => {
  for (const field of columns) {
    if (field.classification === 'public') assert.equal(field.personalData, false, `${field.entity}.${field.id}`)
    if (field.classification === 'identity') assert.equal(field.personalData, true, `${field.entity}.${field.id}`)
  }
  for (const entity of all) assert.equal(entity.holdsPersonalData, entity.fields.some((field) => field.personalData), entity.id)
  // Every identifier that points at a person is classified as identity, in every entity that carries it.
  for (const field of columns.filter((item) => /(^|_)(student|staff|advisor|instructor|owner)_id$/.test(item.id))) assert.equal(field.classification, 'identity', `${field.entity}.${field.id}`)
  // Names and emails are identity.
  for (const field of columns.filter((item) => /^(first_name|last_name|email)$/.test(item.id) || (item.entity === 'staff' && item.id === 'name'))) assert.equal(field.classification, 'identity')
  const counts = columns.reduce((sum, field) => ({ ...sum, [field.classification]: (sum[field.classification] || 0) + 1 }), {})
  assert.deepEqual(Object.keys(counts).sort(), ['identity', 'public', 'restricted'], 'no field is classified sensitive: person fields such as sex and race are not loaded by any template yet')
})

test('every status, kind and type column names a registered vocabulary, and money and quantities carry a unit', () => {
  for (const field of columns) {
    if (expectsVocabulary(field.id)) assert.ok(field.vocabulary, `${field.entity}.${field.id} has no vocabulary`)
    if (field.vocabulary) {
      assert.equal(field.type, 'code')
      assert.ok(resolveVocabulary(field.vocabulary), field.vocabulary)
      assert.equal(COLUMN_VOCABULARIES[`${field.entity}.${field.id}`], field.vocabulary)
    }
    if (field.type === 'money') assert.equal(field.unit, 'USD')
    if (field.type === 'quantity') assert.ok(field.unit, `${field.entity}.${field.id} has no unit`)
  }
  assert.deepEqual(columns.filter((field) => field.type === 'money').map((field) => `${field.entity}.${field.id}`).sort(), ['aid_awards.amount', 'charges.amount', 'payment_plans.installment_amount', 'refunds.amount'])
})

test('the authority and the retention are stated for every field, and the retention names the data class', () => {
  for (const field of columns) {
    assert.match(field.authority, /, through the /)
    assert.match(field.retention, /retention policy/)
  }
  assert.match(describeEntity('students').fields[0].retention, /education data/)
  assert.match(describeEntity('charges').fields[0].retention, /financial data/)
  assert.match(describeEntity('staff').fields[0].retention, /employment and access data/)
})

test('the envelope the entities declare is the records store envelope, and the standard accepts exactly those items', () => {
  assert.deepEqual([...STORE_ENVELOPE].sort(), Object.keys(RECORD_ENVELOPE).sort())
  for (const entity of all) assert.deepEqual(entity.envelope, STORE_ENVELOPE)
  const stripped = { ...describeEntity('students'), envelope: STORE_ENVELOPE.filter((name) => name !== 'version') }
  assert.equal(validateEntityDesign(stripped).ok, false, 'an entity that does not claim an envelope item fails the standard')
  assert.equal(validateEntityDesign({ ...describeEntity('students'), envelope: [...STORE_ENVELOPE, 'invented'] }).ok, false)
})

test('entities that change over time say so, use lifecycle states the standard defines, and name effective columns that exist', () => {
  for (const [id, traits] of Object.entries(ENTITY_TRAITS)) {
    const columnTypes = Object.fromEntries(ENTITIES[id].columns.map((column) => [column.id, column.type]))
    for (const column of [traits.effective.from, traits.effective.to].filter(Boolean)) assert.equal(columnTypes[column], 'date', `${id}.${column}`)
    assert.ok(traits.lifecycle.includes('active') && traits.lifecycle.includes('superseded') && traits.lifecycle.includes('voided'), id)
    if (traits.changes) assert.ok(describeEntity(id).changesOverTime)
  }
  for (const id of ['students', 'enrollments', 'holds', 'advising_relationships', 'role_assignments', 'payment_plans']) assert.equal(describeEntity(id).changesOverTime, true, id)
  assert.deepEqual(effectiveDatesFor('holds', { placed_date: '2026-09-01', released_date: '2026-10-01' }), { from: '2026-09-01', to: '2026-10-01' })
  assert.deepEqual(effectiveDatesFor('holds', { placed_date: '2026-09-01' }), { from: '2026-09-01', to: null })
  assert.deepEqual(effectiveDatesFor('students', { status: 'active' }), { from: null, to: null }, 'an entity with no effective column takes the day of the load')
  assert.deepEqual(effectiveDatesFor('unknown', {}), { from: null, to: null })
})

test('no template column carries a person field the people-data epic owns: no birth date, pronouns, chosen name or demographics', () => {
  const banned = /birth|dob|pronoun|preferred|chosen|gender|sex\b|race|ethnic|citizen|veteran|ssn|social|tax|account|routing/i
  for (const field of columns) assert.doesNotMatch(field.id, banned, `${field.entity}.${field.id}`)
})

test('the template version is one value everywhere it is named', () => {
  assert.equal(TEMPLATE_VERSION, TEMPLATES_VERSION)
  // The Ed-Fi staging copy (file-ingestion-manager may not import this package) names the same version. Read as text, not imported.
  const staging = readFileSync(new URL('../../file-ingestion-manager/src/sis-sync.js', import.meta.url), 'utf8')
  assert.equal(staging.match(/ONBOARDING_TEMPLATE_VERSION = '([^']+)'/)?.[1], TEMPLATES_VERSION, 'the Ed-Fi staging copy of the template rules names the same version')
  assert.match(TEMPLATE_VERSION, /^\d{4}-\d{2}-\d{2}\.templates\.v\d+$/)
  assert.equal(describeEntity('students').templateVersion, TEMPLATE_VERSION)
})

test('a column nobody described is reported by the standard, so a new template column cannot slip in', () => {
  const entities = { ...ENTITIES, students: { ...ENTITIES.students, columns: [...ENTITIES.students.columns, { id: 'invented_column', type: 'string', required: false }] } }
  const entity = describeEntity('students', entities)
  const result = validateEntityDesign(entity)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some((item) => item.path === 'students.fields.invented_column' && item.item === 'description'))
  assert.ok(result.errors.some((item) => item.path === 'students.fields.invented_column' && item.item === 'classification'))
  assert.equal(describeEntity('nope'), null)
})
