import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntityDesign } from '../../../src/contracts/entity-design.js'
import {
  MODULE_OWNED_ENTITY_TEMPLATES,
  MODULE_OWNED_MONEY_TABLES,
  MODULE_OWNED_NO_ID_TABLES,
  MODULE_OWNED_PERSON_LINKED_TABLES,
  describeAllModuleOwnedEntities,
  describeModuleOwnedEntity,
} from './module-owned-entity-designs.js'
import { runEntityDesignGate } from './entity-design-gate.js'

const moduleEntities = describeAllModuleOwnedEntities()

test('every module-owned table has a design entry and each entry passes validateEntityDesign', () => {
  assert.equal(moduleEntities.length, Object.keys(MODULE_OWNED_ENTITY_TEMPLATES).length)
  for (const entity of moduleEntities) {
    const result = validateEntityDesign(entity)
    assert.deepEqual(result.errors, [], `${entity.id}: ${result.errors.map((item) => item.message).join('; ')}`)
  }
})

test('person-linked and safety tables are flagged as personal data and carry retention statements', () => {
  for (const id of MODULE_OWNED_PERSON_LINKED_TABLES) {
    const entity = describeModuleOwnedEntity(id)
    assert.equal(entity.holdsPersonalData, true, `${id} holds personal data`)
    for (const field of entity.fields) {
      assert.ok(field.retention && field.retention.includes('retention policy'), `${id}.${field.id} retention`)
    }
  }
  for (const id of ['healthIntakes', 'supportCases', 'incidents', 'disclosureRequests']) {
    const entity = describeModuleOwnedEntity(id)
    assert.equal(entity.holdsPersonalData, true, `${id} is personal data`)
  }
})

test('money tables declare a currency unit, and business keys are declared for tables that have no id column', () => {
  for (const id of MODULE_OWNED_MONEY_TABLES) {
    const entity = describeModuleOwnedEntity(id)
    const moneyFields = entity.fields.filter((field) => field.type === 'money')
    assert.ok(moneyFields.length > 0, `${id} declares money fields`)
    for (const field of moneyFields) assert.equal(field.unit, 'USD', `${id}.${field.id} unit`)
  }
  for (const id of MODULE_OWNED_NO_ID_TABLES) {
    const entity = describeModuleOwnedEntity(id)
    assert.ok(entity.businessKeys.length > 0, `${id} has business keys`)
    assert.ok(!entity.businessKeys.includes('id'), `${id} business key is not plain id`)
  }
})

test('the gate fails a module-owned table with no design entry, and exception reasons are enforced', () => {
  const id = 'seatRequests'
  const templates = { ...MODULE_OWNED_ENTITY_TEMPLATES }
  const descriptor = describeModuleOwnedEntity(id)
  const missing = runEntityDesignGate({
    moduleEntities: templates,
    describeModule: (name) => (name === id ? null : describeModuleOwnedEntity(name)),
  })
  assert.equal(missing.ok, false)
  assert.ok(missing.problems.some((item) => item.entity === id && item.rule === 'undescribed'))

  const shortReason = runEntityDesignGate({
    moduleEntities: templates,
    exceptions: { [id]: { reason: 'later', fingerprint: 'x' } },
    describeModule: (name) => (name === id ? descriptor : describeModuleOwnedEntity(name)),
  })
  assert.ok(shortReason.problems.some((item) => item.entity === id && item.rule === 'exception'))
})
