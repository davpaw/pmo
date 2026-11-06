import assert from 'node:assert/strict'
import test from 'node:test'
import { createFinanceActionHandlers } from './actions.js'

test('owning service records each approved self-service action and refuses an unapproved one', () => {
  const records = []
  const handlers = createFinanceActionHandlers({ records, now: () => '2026-11-03T00:00:00.000Z' })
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

test('with an audit log an approved payment and an approved plan state the finance events the twin folds, and nothing else does', async () => {
  const { validateEvent } = await import('../../../src/contracts/event.js')
  const events = []
  const audit = { append: ({ event }) => events.push(event) }
  const handlers = createFinanceActionHandlers({ audit, now: () => '2026-11-03T00:00:00.000Z' })
  const proposal = { id: 'proposal-1', status: 'approved', intent: { subject: { id: 'student-1' } } }
  const actor = { id: 'person-1' }
  handlers['highered.finances.payment']({ proposal, step: { workUnitId: 'highered.finances.payment', payload: { amountCents: 25000 } }, actor })
  handlers['highered.finances.payment']({ proposal, step: { workUnitId: 'highered.finances.payment', payload: { amountCents: 0 } }, actor })
  handlers['highered.finances.payment']({ proposal, step: { workUnitId: 'highered.finances.payment', payload: { amountCents: 12.5 } }, actor })
  handlers['highered.finances.payment-plan']({ proposal, step: { workUnitId: 'highered.finances.payment-plan', payload: {} }, actor })
  assert.deepEqual(events.map((event) => event.type), ['finances.payment_posted', 'finances.payment_plan_decided'])
  assert.deepEqual(events.flatMap(validateEvent), [])
  assert.deepEqual(events[0].entityRefs, [{ type: 'student', id: 'student-1' }])
  assert.equal(events[0].payload.amountCents, 25000)
  assert.equal(events[1].payload.decision, 'approved')
  assert.equal(events[0].causedBy.proposalId, 'proposal-1')
  assert.throws(() => handlers['highered.finances.payment']({ proposal: { ...proposal, status: 'declined' }, step: { workUnitId: 'highered.finances.payment', payload: { amountCents: 100 } }, actor }), (error) => error.code === 'NOT_APPROVED')
  assert.equal(events.length, 2, 'a refused proposal states nothing')
  const quiet = createFinanceActionHandlers()
  assert.equal(quiet['highered.finances.payment']({ proposal, step: { workUnitId: 'highered.finances.payment', payload: { amountCents: 100 } }, actor }).status, 'recorded')
})

test('the event helpers refuse what the twin would ignore', async () => {
  const { paymentPlanDecidedEvent, paymentPlanProposedEvent, paymentPostedEvent, planTermsChangedEvent } = await import('./events.js')
  const at = '2026-11-03T00:00:00.000Z'
  assert.throws(() => paymentPostedEvent({ studentId: 's1', amountCents: -5, at }), TypeError)
  assert.throws(() => paymentPostedEvent({ amountCents: 5, at }), TypeError)
  assert.throws(() => paymentPlanDecidedEvent({ studentId: 's1', decision: 'maybe', at }), TypeError)
  assert.equal(paymentPlanDecidedEvent({ studentId: 's1', decision: 'declined', at }).payload.decision, 'declined')
  assert.equal(paymentPlanProposedEvent({ studentId: 's1', at }).type, 'finances.payment_plan_proposed')
  assert.deepEqual(planTermsChangedEvent({ before: { maxInstallments: 4, minBalanceCents: 50000, extra: 1 }, after: { maxInstallments: 6, minBalanceCents: 50000 }, at, actorId: 'p1' }).payload.after, { maxInstallments: 6, minBalanceCents: 50000 })
})
