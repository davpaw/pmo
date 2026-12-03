import test from 'node:test'
import assert from 'node:assert/strict'
import { entityMetadataSetup, reviewEntityMetadataDeclarations, reviewEntityPersistence } from './entity-metadata.js'
import { PMO_ENTITY_CONFIGURATION, PMO_ENTITY_SOURCES, PMO_PERSISTENCE_CONFIGURATION, PMO_PERSISTENCE_SOURCES } from '../../../src/contracts/pmo-entities.js'

test('setup carries finite metadata configuration without new credentials/services/schema writes', () => {
  const setup = entityMetadataSetup()
  assert.deepEqual(setup.configuration, PMO_ENTITY_CONFIGURATION)
  assert.deepEqual(setup.sources, Object.values(PMO_ENTITY_SOURCES))
  for (const field of ['credentials', 'ports', 'services']) assert.deepEqual(setup[field], [])
  assert.match(setup.readiness, /not installed/)
  assert.match(setup.review.join(' '), /6\.1\.43/)
  setup.sources.push('unsafe'); setup.configuration.binding = 'unsafe'
  assert.deepEqual(entityMetadataSetup().sources, Object.values(PMO_ENTITY_SOURCES))
  assert.equal(entityMetadataSetup().configuration.binding, PMO_ENTITY_CONFIGURATION.binding)
})

test('setup uses the same reviewed registration boundary and documents the complete lifecycle', () => {
  const setup = entityMetadataSetup()
  assert.deepEqual(setup.declarations.lifecycle, ['register', 'refresh', 'review', 'upgrade', 'remove'])
  assert.match(setup.declarations.freshness, /unverified deployment/)
  const result = reviewEntityMetadataDeclarations({ metadata: { version: 1, entities: [], coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false } }, bindings: [] })
  assert.equal(result.governance.deployment, 'unverified')
  assert.deepEqual(result.metadata.entities, [])
})
test('setup carries the persistence provenance lifecycle with no credential, service, port or schema write', () => {
  const { persistence } = entityMetadataSetup()
  assert.deepEqual(persistence.sources, Object.values(PMO_PERSISTENCE_SOURCES))
  assert.deepEqual(persistence.configuration, PMO_PERSISTENCE_CONFIGURATION)
  for (const field of ['credentials', 'ports', 'services']) assert.deepEqual(persistence[field], [])
  assert.deepEqual(persistence.lifecycle.map(item => item.stage), ['register', 'refresh', 'review', 'upgrade', 'remove'])
  assert.match(persistence.lifecycle.find(item => item.stage === 'remove').how, /unknown, never absent/)
  assert.match(persistence.freshness, /deployment freshness is unverified/)
  assert.match(persistence.review.join(' '), /no Person entity/i)
  assert.match(persistence.review.join(' '), /prove no field present or absent/)
  assert.doesNotMatch(JSON.stringify(persistence), /https?:|[\w.+-]+@[\w-]+\.[a-z]|HIGHERED_DATABASE_URL/)
  persistence.sources.push('unsafe')
  assert.deepEqual(entityMetadataSetup().persistence.sources, Object.values(PMO_PERSISTENCE_SOURCES))
  assert.throws(() => reviewEntityPersistence({ extension: 'persistence', version: 2 }), /Invalid persistence document/)
})
