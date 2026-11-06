import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvent } from '../../../src/contracts/event.js'
import { FINE_POSTING_EVENT, finePaidEvent, recordFinePaid, recordFinePayment } from './index.js'

const citation = { id: 'CIT-1', violation: 'wrong-lot', issuedAt: '2026-10-01T00:00:00Z', status: 'issued', plate: 'ABC123', payments: [] }

test('a posted payment is an event naming the citation and the amount, never a plate', () => {
  const paid = recordFinePayment(citation, { amountCents: 2000, at: '2026-10-05T00:00:00Z', by: 'clerk-1' })
  assert.equal(paid.ok, true)
  const events = []
  const event = recordFinePaid({ append: ({ event: next }) => events.push(next) }, { posting: paid.posting, studentId: 'S1', by: 'clerk-1' })
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, FINE_POSTING_EVENT)
  assert.deepEqual(event.entityRefs, [{ type: 'citation', id: 'CIT-1' }, { type: 'student', id: 'S1' }])
  assert.deepEqual(event.payload, { amountCents: 2000 })
  assert.doesNotMatch(JSON.stringify(event), /ABC123/)
  assert.equal(finePaidEvent({ posting: paid.posting, studentId: 'S1', by: 'clerk-1' }).id, event.id, 'the same payment has the same id')
  assert.equal(events.length, 1)
})

test('a fine event needs a posting with whole cents, who took it, and an audit log', () => {
  const posting = { event: FINE_POSTING_EVENT, citationId: 'CIT-1', amountCents: 500, at: '2026-10-05T00:00:00Z' }
  assert.throws(() => finePaidEvent({ posting: { ...posting, amountCents: 0 }, by: 'x' }), TypeError)
  assert.throws(() => finePaidEvent({ posting: { ...posting, amountCents: 1.5 }, by: 'x' }), TypeError)
  assert.throws(() => finePaidEvent({ posting }), TypeError)
  assert.throws(() => recordFinePaid(undefined, { posting, by: 'x' }), TypeError)
})
