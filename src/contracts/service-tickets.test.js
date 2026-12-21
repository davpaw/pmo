import test from 'node:test'
import assert from 'node:assert/strict'
import { MODEL_ACCESS, SERVICE_TICKET_UNIT, TICKET_ACCESS, ticketInputProblems, ticketSettingsProblems, ticketText } from './service-tickets.js'
import { TICKET_WORK_UNIT } from './request-types.js'

test('the ticket unit is the one a ticket type names, and no model or other role has any access', () => {
  assert.equal(SERVICE_TICKET_UNIT, TICKET_WORK_UNIT)
  assert.equal(MODEL_ACCESS, 'never')
  assert.deepEqual(TICKET_ACCESS.model, []); assert.deepEqual(TICKET_ACCESS['every-other-role'], [])
  assert.ok(Object.isFrozen(TICKET_ACCESS))
})

test('what a student sends is checked for the kind, the two short fields, the detail and anything extra', () => {
  const good = { typeId: 'room-issue', what: 'No heat', where: 'Maple 214', detail: 'Cold since Monday.' }
  assert.deepEqual(ticketInputProblems(good), [])
  assert.deepEqual(ticketInputProblems({ ...good, detail: undefined }), [])
  assert.ok(ticketInputProblems({ ...good, what: '' }).length)
  assert.ok(ticketInputProblems({ ...good, where: 'x'.repeat(121) }).length)
  assert.ok(ticketInputProblems({ ...good, detail: 'x'.repeat(501) }).length)
  assert.ok(ticketInputProblems({ ...good, studentId: 'someone-else' }).some((text) => /studentId/.test(text)))
  assert.ok(ticketInputProblems({ ...good, typeId: 'Bad Id' }).length)
  assert.ok(ticketInputProblems(null).length)
  assert.equal(ticketText('a\u0000b', 20), null)
})

test('settings need office ids with staff roles, and a whole-month retention period from 1 to 120', () => {
  assert.deepEqual(ticketSettingsProblems({ offices: { 'residence-life': ['housing-coordinator'] }, retentionMonths: 12 }), [])
  assert.ok(ticketSettingsProblems({ offices: { 'Bad Office': ['x'] } }).length)
  assert.ok(ticketSettingsProblems({ offices: { it: [] } }).length)
  assert.ok(ticketSettingsProblems({ offices: [] }).length)
  for (const months of [0, 121, 1.5, '12']) assert.ok(ticketSettingsProblems({ offices: {}, retentionMonths: months }).length, String(months))
})
