import assert from 'node:assert/strict'
import test from 'node:test'
import { createFinanceActionHandlers, createFinanceActionRecords, FINANCE_ACTION_WORK_UNITS } from './actions.js'

const NOW = '2026-11-03T00:00:00.000Z'
const proposal = (over = {}) => ({
  id: 'proposal-1', status: 'approved', expiresAt: '2026-11-04T00:00:00.000Z', intent: { subject: { id: 'student-1' } },
  steps: [], approvals: [{ actorId: 'approver-1', role: 'student-accounts', rationale: 'reviewed', at: NOW }],
  decision: { policyVersions: [{ policyId: 'money.plan', version: 2 }] }, ...over,
})
const withStep = (workUnitId, over = {}) => { const p = proposal(over); p.steps = [{ workUnitId, payload: { amountCents: 25000 } }]; return { proposal: p, step: p.steps[0] } }
const actor = { id: 'person-1' }

test('owning service records each approved self-service action and refuses an unapproved one', () => {
  const records = []
  const handlers = createFinanceActionHandlers({ records, now: () => NOW })
  for (const [workUnitId, handler] of Object.entries(handlers)) {
    const p = proposal({ id: `proposal-${workUnitId}`, steps: [] })
    const step = { workUnitId, payload: workUnitId.includes('payment-plan') ? { installments: 3 } : { amountCents: 25000 } }
    p.steps = [step]
    const result = handler({ proposal: p, step, actor, grant: { expiresAt: p.expiresAt } })
    assert.equal(result.status, 'recorded')
  }
  assert.equal(records.length, Object.keys(handlers).length)
  assert.ok(records.every((record) => record.subjectId === 'student-1'))
  const [workUnitId, handler] = Object.entries(handlers)[0]
  const rejected = proposal({ id: 'rejected-proposal', steps: [{ workUnitId, payload: { amountCents: 100 } }] })
  assert.throws(() => handler({ proposal: { ...rejected, status: 'drafted' }, step: rejected.steps[0], actor, grant: { expiresAt: rejected.expiresAt } }), (error) => error.code === 'NOT_APPROVED')
})

test('durable finance records guard against replay and corruption', () => {
  const values = new Map()
  let locked = false
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { assert.equal(locked, true); values.set(key, value) }, withLock: (key, run) => { assert.equal(key, 'finances-actions-v1'); locked = true; try { return run() } finally { locked = false } } }
  const records = createFinanceActionRecords({ storage })
  const handlers = createFinanceActionHandlers({ records, now: () => NOW })
  const unit = FINANCE_ACTION_WORK_UNITS[0]
  const args = withStep(unit)
  handlers[unit]({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } })
  assert.equal(records.read().length, 1)
  assert.throws(() => handlers[unit]({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } }), { code: 'ALREADY_EXECUTED' })
  values.set('finances-actions-v1', '{corrupt')
  assert.throws(() => createFinanceActionRecords({ storage }), { code: 'ACTION_STORE_UNREADABLE' })
})

test('every finance executor records policy versions and approvers, and emits events before it writes the record', () => {
  const records = []
  const audited = []
  const handlers = createFinanceActionHandlers({ records, audit: { append: ({ event }) => audited.push(event) }, now: () => NOW })
  for (const unit of FINANCE_ACTION_WORK_UNITS) {
    const args = withStep(unit, { id: `proposal-${records.length + 1}` })
    const result = handlers[unit]({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } })
    assert.equal(result.status, 'recorded')
    assert.deepEqual(result.policyVersions, [{ policyId: 'money.plan', version: 2 }])
    assert.deepEqual(result.approvedBy, [{ actorId: 'approver-1', role: 'student-accounts' }])
  }
  assert.equal(records.length, 2)
  assert.equal(audited.length, 2)
  assert.deepEqual(audited.map((event) => event.type), ['finances.payment_posted', 'finances.payment_plan_decided'])
})

test('finance execution refuses an expired or wrong-step proposal', () => {
  const records = []
  const handlers = createFinanceActionHandlers({ records, now: () => NOW })
  const unit = FINANCE_ACTION_WORK_UNITS[0]
  const args = withStep(unit)
  assert.throws(() => handlers[unit]({ ...args, actor, grant: { expiresAt: NOW } }), { code: 'PROPOSAL_EXPIRED' })
  const wrong = { ...args, step: { workUnitId: FINANCE_ACTION_WORK_UNITS[1], payload: { amountCents: 25000 } } }
  assert.throws(() => handlers[unit](wrong), { code: 'WORK_UNIT_MISMATCH' })
})

test('with an audit log an approved payment and an approved plan state the finance events the twin folds, and nothing else does', async () => {
  const { validateEvent } = await import('../../../src/contracts/event.js')
  const events = []
  const audit = { append: ({ event }) => events.push(event) }
  const handlers = createFinanceActionHandlers({ audit, now: () => '2026-11-03T00:00:00.000Z' })
  const actor = { id: 'person-1' }
  const base = { id: 'proposal-1', status: 'approved', expiresAt: '2026-11-04T00:00:00.000Z', intent: { subject: { id: 'student-1' } }, approvals: [{ actorId: 'approver-1', role: 'student-accounts' }], decision: { policyVersions: [{ policyId: 'money.plan', version: 2 }] } }
  const payment = { ...base, id: 'proposal-1', expiresAt: '2026-11-04T00:00:00.000Z', steps: [{ workUnitId: 'highered.finances.payment', payload: { amountCents: 25000 } }] }
  const plan = { ...base, id: 'proposal-2', expiresAt: '2026-11-04T00:00:00.000Z', steps: [{ workUnitId: 'highered.finances.payment-plan', payload: {} }] }
  handlers['highered.finances.payment']({ proposal: payment, step: payment.steps[0], actor, grant: { expiresAt: payment.expiresAt } })
  handlers['highered.finances.payment-plan']({ proposal: plan, step: plan.steps[0], actor, grant: { expiresAt: plan.expiresAt } })
  assert.deepEqual(events.map((event) => event.type), ['finances.payment_posted', 'finances.payment_plan_decided'])
  assert.deepEqual(events.flatMap(validateEvent), [])
  assert.deepEqual(events[0].entityRefs, [{ type: 'student', id: 'student-1' }])
  assert.equal(events[0].payload.amountCents, 25000)
  assert.equal(events[1].payload.decision, 'approved')
  assert.equal(events[0].causedBy.proposalId, 'proposal-1')
  assert.throws(() => handlers['highered.finances.payment']({ proposal: { ...base, id: 'proposal-3', status: 'declined', expiresAt: '2026-11-04T00:00:00.000Z', steps: [{ workUnitId: 'highered.finances.payment', payload: { amountCents: 100 } }] }, step: { workUnitId: 'highered.finances.payment', payload: { amountCents: 100 } }, actor, grant: { expiresAt: '2026-11-04T00:00:00.000Z' } }), (error) => error.code === 'NOT_APPROVED')
  assert.equal(events.length, 2, 'a refused proposal states nothing')
  const quiet = createFinanceActionHandlers({ now: () => NOW })
  assert.equal(quiet['highered.finances.payment']({ proposal: { ...base, id: 'proposal-4', steps: [{ workUnitId: 'highered.finances.payment', payload: { amountCents: 100 } }] }, step: { workUnitId: 'highered.finances.payment', payload: { amountCents: 100 } }, actor, grant: { expiresAt: base.expiresAt } }).status, 'recorded')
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

test('a payment proposal is refused when not approved, expired or already executed, and the ledger records the policy and approvers', () => {
  const records = []
  const events = []
  const now = () => '2026-11-03T00:00:00.000Z'
  const handlers = createFinanceActionHandlers({ records, audit: ({ event }) => events.push(event), now })
  const step = { workUnitId: 'highered.finances.payment', payload: { amountCents: 25000 } }
  const proposal = {
    id: 'proposal-1',
    status: 'approved',
    expiresAt: '2026-11-04T00:00:00.000Z',
    intent: { subject: { id: 'student-1' } },
    steps: [step],
    decision: { policyVersions: ['money.v1'] },
    approvals: [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }],
  }
  const grant = { expiresAt: proposal.expiresAt, approvedBy: ['approver-1'] }

  assert.equal(handlers['highered.finances.payment']({ proposal, step, actor: { id: 'staff-1' }, grant }).status, 'recorded')
  assert.equal(records.length, 1)
  assert.deepEqual(records[0].policyVersions, ['money.v1'])
  assert.deepEqual(records[0].approvedBy, [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }])
  assert.equal(events[0].type, 'finances.action_recorded')
  assert.deepEqual(events[0].policyVersions, ['money.v1'])
  assert.deepEqual(events[0].approvedBy, [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }])
  assert.throws(() => handlers['highered.finances.payment']({ proposal: { ...proposal, status: 'drafted' }, step, actor: { id: 'staff-1' }, grant }), (error) => error.code === 'NOT_APPROVED')
  assert.throws(() => handlers['highered.finances.payment']({ proposal: { ...proposal, expiresAt: '2026-11-02T00:00:00.000Z' }, step, actor: { id: 'staff-1' }, grant: { ...grant, expiresAt: '2026-11-02T00:00:00.000Z' } }), (error) => error.code === 'PROPOSAL_EXPIRED')
  assert.throws(() => handlers['highered.finances.payment']({ proposal, step, actor: { id: 'staff-1' }, grant }), (error) => error.code === 'ALREADY_EXECUTED')
})
