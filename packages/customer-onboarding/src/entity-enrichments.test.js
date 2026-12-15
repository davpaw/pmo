import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PMO_ENTITY_SOURCES as P, pmoFieldPresence } from '../../../src/contracts/pmo-entities.js'
import { producePmoEntityMetadata, produceGovernedPmoEntityMetadata } from './pmo-metadata.js'
import { ENRICHMENT_VERSION, entityDescription, entityEnrichmentDeclarations } from './entity-enrichments.js'
import { describeAllEntities, publicDescription } from './entity-descriptors.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const sources = Object.fromEntries(Object.values(P).map((path) => [path, readFileSync(new URL(path, `file://${root}`), 'utf8')]))
const baseline = producePmoEntityMetadata({ sources })
const declarations = entityEnrichmentDeclarations(baseline.metadata)
const governed = produceGovernedPmoEntityMetadata({ sources, declarations })

test('there is one reviewed enrichment for each of the 22 import entities, with a description for every column', () => {
  assert.equal(ENRICHMENT_VERSION, '2.0.0')
  assert.equal(declarations.length, 24)
  assert.equal(declarations.reduce((sum, item) => sum + Object.keys(item.enrichment.fields).length, 0), 147)
  for (const item of declarations) {
    assert.equal(item.kind, 'enrichment')
    const entity = baseline.metadata.entities.find((candidate) => candidate.id === item.base.entityId)
    assert.deepEqual(Object.keys(item.enrichment.fields), entity.fields.map((field) => field.id), item.id)
    assert.equal(publicDescription(item.enrichment.description), true, item.id)
    for (const field of Object.values(item.enrichment.fields)) assert.deepEqual(Object.keys(field), ['description'], 'a description only: no privacy class, type or other attribute')
  }
})

test('the entity browser governance accepts every declaration as current and reports the descriptions', () => {
  assert.equal(governed.governance.declarations.length, 24)
  assert.ok(governed.governance.declarations.every((item) => item.status === 'current'), JSON.stringify(governed.governance.declarations.filter((item) => item.status !== 'current')))
  const students = governed.governance.entities.find((item) => item.id === 'highered.students.csv') ?? governed.governance.entities.find((item) => JSON.stringify(item).includes('highered.students.csv'))
  assert.ok(students, 'the students entity is in the governance sidecar')
  const text = JSON.stringify(governed.governance)
  assert.ok(text.includes('The college email address of the student.'))
  assert.ok(text.includes(entityDescription(describeAllEntities().find((item) => item.id === 'students'))))
})

test('the descriptions widen nothing: structure, ownership, constraints and every privacy class are unchanged', () => {
  for (const entity of baseline.metadata.entities) {
    const after = governed.metadata.entities.find((item) => item.id === entity.id)
    assert.deepEqual(after.fields, entity.fields, entity.id)
    assert.equal(after.privacy, entity.privacy)
    for (const key of ['schemaOwner', 'steward', 'relationships', 'evidence', 'coverage']) assert.deepEqual(after[key], entity[key], `${entity.id} ${key}`)
  }
  // Classes are the dictionary's (6.1.59); the descriptions neither set nor widen any.
  assert.ok(governed.metadata.entities.flatMap((item) => item.fields.map((field) => [field, baseline.metadata.entities.find((entity) => entity.id === item.id).fields.find((before) => before.id === field.id)])).every(([field, before]) => field.privacy === before.privacy))
  const students = governed.metadata.entities.find((item) => item.id === 'highered.students.csv')
  assert.equal(pmoFieldPresence(governed.metadata, students.id, 'pronouns'), 'absent-in-variant', 'the people-data fields are still absent; this step adds none')
  assert.equal(students.fields.length, 7)
})

test('a changed source makes the declarations stale rather than silently describing the wrong thing', () => {
  const changed = { ...sources, [P.templates]: `${sources[P.templates]}\n// reviewed change` }
  const stale = produceGovernedPmoEntityMetadata({ sources: changed, declarations })
  const own = (result) => result.governance.declarations.filter((item) => item.index !== null)
  assert.equal(own(stale).length, 24)
  assert.ok(own(stale).every((item) => item.status === 'stale-base'), 'every declaration is stale and none is applied')
  assert.equal(own(stale).some((item) => item.status === 'current'), false)
  const rebuilt = entityEnrichmentDeclarations(producePmoEntityMetadata({ sources: changed }).metadata)
  assert.ok(own(produceGovernedPmoEntityMetadata({ sources: changed, declarations: rebuilt })).every((item) => item.status === 'current'), 'built again from the changed sources, they are current')
})

test('building a declaration for an entity the metadata does not have, or with an unshowable description, fails loudly', () => {
  assert.throws(() => entityEnrichmentDeclarations({ entities: [] }), /no import entity/)
  const descriptors = describeAllEntities().map((item) => (item.id === 'terms' ? { ...item, description: 'A private record.' } : item))
  assert.throws(() => entityEnrichmentDeclarations(baseline.metadata, descriptors), /cannot be shown publicly/)
})
