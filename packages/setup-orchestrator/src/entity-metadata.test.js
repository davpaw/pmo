import test from 'node:test'
import assert from 'node:assert/strict'
import { entityMetadataSetup, reviewEntityMetadataDeclarations } from './entity-metadata.js'
import { PMO_ENTITY_CONFIGURATION, PMO_ENTITY_SOURCES } from '../../../src/contracts/pmo-entities.js'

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