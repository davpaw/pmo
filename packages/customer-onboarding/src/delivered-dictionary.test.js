import test from 'node:test'
import assert from 'node:assert/strict'
import { ENTITY_HOMES, PERMANENT_RECORD, UNMASK_ROLES, atRestKeyRef, deliveredDdl, deliveredDictionary, deliveredStorage, deliveredUnmaskRoles, dictionaryTemplateCsv, validateDeliveredDictionary } from './delivered-dictionary.js'
import { KEY_REFERENCE, displayValue, effectiveSecurity, keyRefProblem, resolveEntity } from '../../../src/contracts/data-dictionary.js'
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

const entity = (id) => deliveredDictionary().entities.find((e) => e.id === id)
const attribute = (id, name) => entity(id).attributes.find((a) => a.name === name)

test('every delivered entity names its owner, steward and custodian; personal data is encrypted at rest under a key reference', () => {
  for (const item of deliveredDictionary().entities) {
    const security = effectiveSecurity(resolveEntity(deliveredDictionary(), item.id).entity)
    assert.equal(security.owner, item.owner, item.id)
    assert.equal(security.steward, 'data-steward')
    assert.equal(security.encryptionAtRest.required, item.holdsPersonalData, item.id)
    if (item.holdsPersonalData) {
      assert.equal(security.encryptionAtRest.keyRef, atRestKeyRef(item.workspace))
      assert.equal(keyRefProblem(security.encryptionAtRest.keyRef), null)
    }
  }
})

test('person, identifier, aid and financial attributes carry protections; every sensitive or restricted personal attribute is protected', () => {
  for (const item of deliveredDictionary().entities) {
    for (const a of item.attributes) {
      if (a.personalData && ['sensitive', 'restricted'].includes(a.classification)) assert.ok(a.protection && a.protection.kind !== 'none', `${item.id}.${a.name}`)
      if (a.protection?.keyRef) assert.ok(KEY_REFERENCE.test(a.protection.keyRef), `${item.id}.${a.name}`)
    }
  }
  // Person profile and identifiers.
  assert.equal(attribute('students', 'student_id').protection.mask.rule, 'last-four')
  assert.equal(attribute('students', 'first_name').protection.mask.rule, 'first-initial')
  assert.equal(attribute('students', 'email').protection.mask.rule, 'partial-email')
  assert.equal(attribute('staff', 'email').protection.mask.rule, 'partial-email')
  // Aid and financial amounts are encrypted and shown in buckets; grades are encrypted.
  for (const [id, name] of [['aid_awards', 'amount'], ['charges', 'amount'], ['refunds', 'amount'], ['payment_plans', 'installment_amount'], ['grades', 'grade'], ['sap_reviews', 'gpa']]) {
    assert.equal(attribute(id, name).protection.kind, 'encrypt', `${id}.${name}`)
    assert.equal(attribute(id, name).protection.algorithm, 'AES-256-GCM')
  }
  assert.equal(attribute('aid_awards', 'amount').protection.mask.rule, 'range-bucket')
  // Key and foreign-key columns are only masked, so tables still join.
  for (const item of deliveredDictionary().entities) for (const key of item.businessKeys) assert.ok(!['encrypt', 'hash'].includes(attribute(item.id, key).protection?.kind), `${item.id}.${key}`)
})

test('only the owning office sees a protected value unmasked', () => {
  const amount = attribute('aid_awards', 'amount')
  assert.deepEqual(amount.protection.mask.unmaskedFor, [...UNMASK_ROLES['financial aid office']])
  assert.deepEqual(displayValue(amount, { minor: 450000, currency: 'USD' }, ['aid-director']), { minor: 450000, currency: 'USD' })
  assert.equal(displayValue(amount, { minor: 450000, currency: 'USD' }, ['student-accounts']), '400000 to 500000 USD minor units')
  assert.equal(displayValue(attribute('students', 'email'), 'ada.lovelace@pitt.edu', ['advisor']), 'a****@pitt.edu')
  assert.ok(deliveredUnmaskRoles().includes('registrar'))
  assert.ok(Object.keys(UNMASK_ROLES).every((owner) => deliveredDictionary().entities.some((e) => e.owner === owner)), 'every listed office owns an entity')
  assert.ok(deliveredDictionary().entities.every((e) => UNMASK_ROLES[e.owner]), 'every owner has unmask roles')
})

test('encrypted delivered columns are stored as bytes in the generated tables', () => {
  const { relational } = deliveredStorage('aid_awards')
  assert.equal(relational.columns.find((c) => c.column === 'amount').sqlType, 'bytea')
  assert.equal(relational.columns.find((c) => c.column === 'student_id').sqlType, 'text')
  assert.match(deliveredDdl(), /"amount" bytea/)
})
