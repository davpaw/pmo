import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvent } from '../../../src/contracts/event.js'
import { CARD_ADVANCED_EVENT, CARD_STAGES, advanceCard, cardAdvancedEvent, createIdReadHandlers, createStudentIdService, recordCardAdvance } from './index.js'

const service = createStudentIdService()
const handler = createIdReadHandlers(service)['highered.identity.card-production']

test('the production read is role-gated and returns stages, counts and wait days only', () => {
  assert.deepEqual(handler.roles, ['id-office'])
  const answer = handler.run({})
  assert.deepEqual(answer.stages, CARD_STAGES)
  assert.deepEqual(Object.keys(answer.queue), [...CARD_STAGES])
  assert.deepEqual(Object.keys(answer.waits).sort(), ['photo', 'pickup', 'production', 'sync'])
  assert.doesNotMatch(JSON.stringify(answer), /\d{8,}|S1\d{6}|cardNumber/)
  assert.equal(answer.waits.production.recorded, false, 'a wait with no events is not recorded, not zero')
})

test('an accepted move is an event naming the stage and who moved it, never a card number', () => {
  const row = { studentId: 's-1', status: 'replacement-pending', photoStatus: 'accepted', cardNumber: '9876543210' }
  const skipped = advanceCard(row, { to: 'ready-for-pickup', at: '2026-10-18T10:00:00Z', by: 'id-office' })
  assert.equal(skipped.ok, false, 'a card is not moved two stages at once')
  const step = advanceCard(row, { to: 'printing', at: '2026-10-18T10:00:00Z', by: 'id-office' })
  assert.equal(step.ok, true)
  const log = []
  const event = recordCardAdvance({ append: ({ event: next }) => log.push(next) }, step.event)
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, CARD_ADVANCED_EVENT)
  assert.deepEqual(event.payload, { stage: 'printed' })
  assert.deepEqual(event.entityRefs, [{ type: 'student', id: 's-1' }])
  assert.deepEqual(event.actor, { kind: 'person', id: 'id-office' })
  assert.doesNotMatch(JSON.stringify(event), /9876543210/)
  assert.equal(cardAdvancedEvent(step.event).id, event.id, 'the same move has the same id')
  assert.equal(log.length, 1)
})

test('a card event needs a stage and an audit log', () => {
  assert.throws(() => cardAdvancedEvent({ studentId: 's-1' }), TypeError)
  assert.throws(() => recordCardAdvance(null, { studentId: 's-1', kind: 'ready', at: '2026-10-18T10:00:00Z', by: 'x' }), TypeError)
})
