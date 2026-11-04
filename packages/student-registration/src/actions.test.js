import assert from 'node:assert/strict'
import test from 'node:test'
import { createRegistrationActionHandlers } from './actions.js'

test('owning service records each approved self-service action and refuses an unapproved one', () => {
  const records = []
  const handlers = createRegistrationActionHandlers({ records, now: () => '2026-11-03T00:00:00.000Z' })
  const proposal = { id: 'proposal-1', status: 'approved', intent: { subject: { id: 'student-1' } } }
  for (const [workUnitId, handler] of Object.entries(handlers)) {
    const result = handler({ proposal, step: { workUnitId, payload: { action: 'requested' } }, actor: { id: 'person-1' } })
    assert.equal(result.status, 'recorded')
  }
  assert.equal(records.length, Object.keys(handlers).length)
  assert.ok(records.every((record) => record.proposalId === proposal.id && record.subjectId === 'student-1'))
  const [workUnitId, handler] = Object.entries(handlers)[0]
  assert.throws(() => handler({ proposal: { ...proposal, status: 'drafted' }, step: { workUnitId }, actor: { id: 'person-1' } }), (error) => error.code === 'NOT_APPROVED')
})
