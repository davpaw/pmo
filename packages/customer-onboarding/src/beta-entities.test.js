import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ENTITIES, REFERENCES } from './templates.js'
import { BETA_UNIT_NEEDS, ENTITY_SUPPLY, SUPPLY_KINDS, betaEntityPlan, buildOnboardingPlan, renderPlanText } from './index.js'

// The PMO's catalog says which modules are in the beta and which units each has; it is read as data, not imported.
const catalog = JSON.parse(fs.readFileSync(new URL('../../pmo/data/catalog.generated.json', import.meta.url), 'utf8'))
const betaModules = new Set(catalog.modules.filter((module) => module.tags.includes('beta')).map((module) => module.id))
const betaUnits = catalog.capabilities.filter((capability) => betaModules.has(capability.module))

test('every beta unit says which entities it needs, and nothing else is listed', () => {
  assert.deepEqual(Object.keys(BETA_UNIT_NEEDS).sort(), betaUnits.map((unit) => unit.id).sort())
  assert.ok(betaUnits.length >= 50)
})

test('the records directory reads the existing students import, like the other record reads', () => {
  assert.deepEqual(BETA_UNIT_NEEDS['highered.records.directory'], ['students'])
  const supplied = betaEntityPlan().find((item) => item.id === 'students')
  assert.equal(supplied.kind, 'import')
  assert.equal(supplied.template, 'in the import templates')
  assert.ok(supplied.units.includes('highered.records.directory'), 'students covers the records directory')
})

test('4.7.27: governed card and People decisions use existing imported beta entities', () => {
  const expected = {
    'highered.identity.card-advance': ['id_credentials', 'students'],
    'highered.identity.record-intake': ['id_credentials', 'students'],
    'highered.people.role-decision': ['role_assignments', 'staff'],
    'highered.people.access-certification': ['role_assignments', 'staff'],
  }
  const plan = betaEntityPlan()
  for (const [unit, entities] of Object.entries(expected)) {
    assert.deepEqual(BETA_UNIT_NEEDS[unit], entities)
    for (const entity of entities) {
      const supplied = plan.find((item) => item.id === entity)
      assert.equal(supplied.kind, 'import')
      assert.equal(supplied.template, 'in the import templates')
      assert.ok(supplied.units.includes(unit), `${entity} covers ${unit}`)
    }
  }
})

test('every entity a unit names is one the plan knows how to get, and every entity is needed by some unit', () => {
  const known = new Set(Object.keys(ENTITY_SUPPLY))
  for (const [unit, entities] of Object.entries(BETA_UNIT_NEEDS)) for (const entity of entities) assert.ok(known.has(entity), `${unit} names ${entity}`)
  const needed = new Set(Object.values(BETA_UNIT_NEEDS).flat())
  for (const entity of known) assert.ok(needed.has(entity), `${entity} is needed by no beta unit`)
})

test('every entity names its source system, who corrects it and how it is supplied', () => {
  for (const [id, how] of Object.entries(ENTITY_SUPPLY)) {
    assert.ok(SUPPLY_KINDS.includes(how.kind), id)
    assert.ok(how.source.length > 3 && how.owner.length > 3, id)
  }
  for (const id of Object.keys(ENTITIES)) assert.equal(ENTITY_SUPPLY[id].kind, 'import', `${id} is an import template`)
  assert.equal(Object.keys(ENTITIES).length, 26, 'the original ten, the twelve the beta adds, the two the LMS import adds (8.81.10), transfer credits (8.23.30) and program requirements (8.23.31)')
})

test('an entity is imported, derived, authored or not loaded in the beta, and only an import has a template', () => {
  for (const [id, how] of Object.entries(ENTITY_SUPPLY)) {
    const hasTemplate = id in ENTITIES
    if (how.kind === 'import') assert.ok(hasTemplate || how.step, `${id} is an import with no template and no step that models it`)
    else assert.equal(hasTemplate, false, `${id} is ${how.kind} so it has no import template`)
  }
  assert.deepEqual(['attendance', 'tax_documents'], Object.entries(ENTITY_SUPPLY).filter(([, how]) => how.kind === 'later').map(([id]) => id).sort())
})

test('each import template is well formed: a required key in its columns, and references that point at an earlier wave', () => {
  for (const [id, template] of Object.entries(ENTITIES)) {
    const columns = new Set(template.columns.map((column) => column.id))
    assert.equal(columns.size, template.columns.length, `${id}: duplicate column`)
    for (const key of template.key) {
      assert.ok(columns.has(key), `${id}: key ${key} is not a column`)
      assert.equal(template.columns.find((column) => column.id === key).required, true, `${id}: key ${key} must be required`)
    }
    for (const reference of REFERENCES[id] ?? []) {
      assert.ok(columns.has(reference.column), `${id}: reference column ${reference.column}`)
      const target = ENTITIES[reference.entity]
      assert.ok(target, `${id} refers to ${reference.entity}`)
      assert.ok(target.columns.some((column) => column.id === reference.targetColumn), `${id}: ${reference.entity} has no ${reference.targetColumn}`)
      assert.ok(target.wave < template.wave, `${id} (wave ${template.wave}) refers to ${reference.entity} (wave ${target.wave}), which loads later`)
    }
  }
  for (const id of Object.keys(REFERENCES)) assert.ok(id in ENTITIES, `${id} has references but no template`)
})

test('the beta adds no wave: every new entity loads within the existing four, so the plan does not get a longer serial chain', () => {
  assert.deepEqual([...new Set(Object.values(ENTITIES).map((template) => template.wave))].sort(), [1, 2, 3, 4])
})

test('no template column can hold an account number, a routing number, a tax identifier, a date of birth or free text about a person', () => {
  const forbidden = /account_?(number|no)|routing|iban|ssn|social|tax_?id|\btin\b|birth|dob|note|comment|reason|diagnos|medical|password|secret|token|phone/i
  for (const [id, template] of Object.entries(ENTITIES)) {
    for (const column of template.columns) assert.doesNotMatch(column.id, forbidden, `${id}.${column.id}`)
  }
})

test('the entity plan lists each entity once with its units, and the onboarding plan carries and prints it', () => {
  const entities = betaEntityPlan()
  assert.equal(new Set(entities.map((item) => item.id)).size, entities.length)
  assert.equal(entities.length, Object.keys(ENTITY_SUPPLY).length)
  const holds = entities.find((item) => item.id === 'holds')
  assert.equal(holds.owner, 'registrar')
  assert.ok(holds.units.includes('highered.registration.registration-change'))
  assert.equal(holds.template, 'in the import templates')
  const plan = buildOnboardingPlan({})
  assert.deepEqual(plan.data.entities, entities)
  const text = renderPlanText(plan)
  for (const kind of SUPPLY_KINDS) assert.match(text, new RegExp(`\\n  ${kind}: `))
  assert.match(text, /refunds \(billing and student accounts system; bursar\)/)
  assert.doesNotMatch(renderPlanText(plan, { detail: false }), /Data the beta needs/, 'the short form stays short')
})
