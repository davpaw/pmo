import test from 'node:test'
import assert from 'node:assert/strict'
import { PMO_ENTITY_SOURCES, PMO_ENTITY_BOUNDS, PMO_ENTITY_CONFIGURATION, publicMetadataText, pmoFieldPresence } from './pmo-entities.js'

test('finite public sources and future binding are explicit, with no new provider', () => {
  assert.equal(Object.keys(PMO_ENTITY_SOURCES).length, PMO_ENTITY_BOUNDS.files)
  assert.equal(PMO_ENTITY_CONFIGURATION.binding, 'packages/pmo/data/entities.json')
  assert.equal(PMO_ENTITY_CONFIGURATION.production, 'unverified')
  assert.equal(PMO_ENTITY_CONFIGURATION.credentials, 'none')
  for (const path of Object.values(PMO_ENTITY_SOURCES)) assert.doesNotMatch(path, /(?:^|\/)(?:data|fixtures|dist|public|node_modules)\//)
})
test('only a current complete variant permits scoped absence', () => {
  const entity = { id: 'students.csv', coverage: 'complete', fields: [{ name: 'student_id' }] }
  const snapshot = { entities: [entity], coverage: { truncated: false } }
  assert.equal(pmoFieldPresence(snapshot, entity.id, 'pronouns'), 'absent-in-variant')
  for (const coverage of ['partial', 'not-recorded']) {
    entity.coverage = coverage
    assert.equal(pmoFieldPresence(snapshot, entity.id, 'pronouns'), 'unknown')
  }
  entity.coverage = 'complete'
  for (const flag of ['stale', 'conflict']) { entity[flag] = true; assert.equal(pmoFieldPresence(snapshot, entity.id, 'student_id'), 'unknown'); delete entity[flag] }
  snapshot.coverage.truncated = true
  assert.equal(pmoFieldPresence(snapshot, entity.id, 'student_id'), 'unknown')
  snapshot.coverage.truncated = false
  snapshot.entities.push({ id: 'students.demo', coverage: 'partial', fields: [{ name: 'pronouns', required: false }] })
  assert.equal(pmoFieldPresence(snapshot, 'students.demo', 'pronouns'), 'present')
  assert.equal(pmoFieldPresence(snapshot, entity.id, 'pronouns'), 'absent-in-variant')
  assert.equal(pmoFieldPresence(snapshot, 'production', 'pronouns'), 'unknown')
})
test('metadata text rejects canary private values and controls', () => {
  for (const text of ['canary@example.invalid', 'secret=canary', 'Bearer canary', 'https://example.invalid', 'line\ncanary']) assert.throws(() => publicMetadataText(text))
  assert.equal(publicMetadataText('email'), 'email', 'field names are not record values')
})