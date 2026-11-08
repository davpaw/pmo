import test from 'node:test'
import assert from 'node:assert/strict'
import { scanHigherEdEntities } from './highered-entities.js'
import { resolveEntityQuestion } from '../agent/entity-context.js'

test('actual HigherEd fresh scans keep original selected authority with distinct visible dates', () => {
  const first = scanHigherEdEntities({ now: () => '2026-11-08T00:00:00.000Z' })
  const next = scanHigherEdEntities({ now: () => '2026-11-08T00:00:01.000Z' })
  assert.equal(first.identity, next.identity)
  assert.notEqual(first.generatedAt, next.generatedAt)
  assert.notEqual(first.governance.generatedAt, next.governance.generatedAt)
  const entityId = 'highered.students.csv'
  const result = resolveEntityQuestion({ snapshot: next, context: { entityId, snapshotIdentity: first.identity }, message: 'Explain this schema' })
  assert.equal(result.pin.snapshotIdentity, first.identity)
  assert.equal(result.pin.entityId, entityId)
})