import test from 'node:test'
import assert from 'node:assert/strict'
import { ENTITY_HOMES, PERMANENT_RECORD, deliveredDdl, deliveredDictionary, deliveredStorage, dictionaryTemplateCsv, validateDeliveredDictionary } from './delivered-dictionary.js'
import { ENTITIES, REFERENCES, entityNames, templateCsv } from './templates.js'

test('the delivered dictionary holds every onboarding entity and validates', () => {
  const dictionary = deliveredDictionary()
  assert.deepEqual(dictionary.entities.map((e) => e.id).sort(), entityNames().sort())
  assert.deepEqual(Object.keys(ENTITY_HOMES).sort(), entityNames().sort(), 'every entity has an owning module')
  const result = validateDeliveredDictionary()
  assert.deepEqual(result.errors, [])
  assert.ok(dictionary.entities.every((e) => e.kind === 'delivered' && e.status === 'approved'))
  assert.ok(dictionary.entities.filter((e) => PERMANENT_RECORD.includes(e.id)).every((e) => e.attributes.every((a) => a.retention === 'indefinite')))
})

test('each entity has a CSV layout whose header is exactly today\'s template header', () => {
  for (const id of entityNames()) {
    const storage = deliveredStorage(id)
    assert.deepEqual(storage.problems, [], id)
    assert.equal(dictionaryTemplateCsv(id).split('\n')[0], templateCsv(id).split('\n')[0], id)
    assert.deepEqual(storage.csv.columns.map((c) => c.column), ENTITIES[id].columns.map((c) => c.id), id)
  }
})

test('each entity has a relational table keyed by its business keys, with a foreign key per template reference', () => {
  for (const id of entityNames()) {
    const { relational } = deliveredStorage(id)
    assert.deepEqual(relational.primaryKey, ENTITIES[id].key, id)
    const expected = (REFERENCES[id] ?? []).map((r) => `${r.column}>${r.entity}.${r.targetColumn}`).sort()
    assert.deepEqual(relational.foreignKeys.map((k) => `${k.columns[0]}>${k.references.table}.${k.references.columns[0]}`).sort(), expected, id)
    assert.deepEqual(relational.unkeyedRelationships, [], id)
  }
})

test('the DDL creates every table once, referenced tables first', () => {
  const ddl = deliveredDdl()
  const created = [...ddl.matchAll(/CREATE TABLE "highered"\."([a-z_]+)"/g)].map((m) => m[1])
  assert.deepEqual([...created].sort(), entityNames().sort())
  for (const [id, references] of Object.entries(REFERENCES)) {
    for (const reference of references) assert.ok(created.indexOf(reference.entity) < created.indexOf(id), `${reference.entity} before ${id}`)
  }
})
