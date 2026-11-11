import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudentAidActionHandlers, createStudentAidActionRecords, STUDENT_AID_ACTION_WORK_UNITS } from './actions.js'

const NOW = '2026-11-03T00:00:00.000Z'
const proposal = (over = {}) => ({
  id: 'proposal-1', status: 'approved', expiresAt: '2026-11-04T00:00:00.000Z', intent: { subject: { id: 'student-1' } },
  steps: [], approvals: [{ actorId: 'approver-1', role: 'financial_aid_reviewer', rationale: 'reviewed', at: NOW }],
  decision: { policyVersions: [{ policyId: 'aid.review', version: 3 }] }, ...over,
})
const withStep = (workUnitId, over = {}) => { const p = proposal(over); p.steps = [{ workUnitId, payload: { action: 'requested' } }]; return { proposal: p, step: p.steps[0] } }
const actor = { id: 'person-1' }

test('owning service records each approved self-service action and refuses an unapproved one', () => {
  const records = []
  const handlers = createStudentAidActionHandlers({ records, now: () => NOW })
  for (const [workUnitId, handler] of Object.entries(handlers)) {
    const p = proposal({ id: `proposal-${workUnitId}`, steps: [] })
    const step = { workUnitId, payload: { action: 'requested' } }
    p.steps = [step]
    const result = handler({ proposal: p, step, actor, grant: { expiresAt: p.expiresAt } })
    assert.equal(result.status, 'recorded')
  }
  assert.equal(records.length, Object.keys(handlers).length)
  assert.ok(records.every((record) => record.subjectId === 'student-1'))
  const [workUnitId, handler] = Object.entries(handlers)[0]
  const rejected = proposal({ id: 'rejected-proposal', steps: [{ workUnitId, payload: { action: 'ignored' } }] })
  assert.throws(() => handler({ proposal: { ...rejected, status: 'drafted' }, step: rejected.steps[0], actor, grant: { expiresAt: rejected.expiresAt } }), (error) => error.code === 'NOT_APPROVED')
})

test('student-aid records persist and replay guards protect each proposal step', () => {
  const values = new Map()
  let locked = false
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { assert.equal(locked, true); values.set(key, value) }, withLock: (key, run) => { assert.equal(key, 'student-aid-actions-v1'); locked = true; try { return run() } finally { locked = false } } }
  const records = createStudentAidActionRecords({ storage })
  const handlers = createStudentAidActionHandlers({ records, now: () => NOW })
  const unit = STUDENT_AID_ACTION_WORK_UNITS[0]
  const args = withStep(unit)
  handlers[unit]({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } })
  assert.equal(records.read().length, 1)
  assert.throws(() => handlers[unit]({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } }), { code: 'ALREADY_EXECUTED' })
  values.set('student-aid-actions-v1', '{corrupt')
  assert.throws(() => createStudentAidActionRecords({ storage }), { code: 'ACTION_STORE_UNREADABLE' })
})

test('every student-aid executor records policy versions and approvers', () => {
  const records = []
  const audited = []
  const handlers = createStudentAidActionHandlers({ records, audit: { append: ({ event }) => audited.push(event) }, now: () => NOW })
  for (const unit of STUDENT_AID_ACTION_WORK_UNITS) {
    const args = withStep(unit, { id: `proposal-${records.length + 1}` })
    const result = handlers[unit]({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } })
    assert.equal(result.status, 'recorded')
    assert.deepEqual(result.policyVersions, [{ policyId: 'aid.review', version: 3 }])
    assert.deepEqual(result.approvedBy, [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }])
  }
  assert.equal(records.length, 2)
  assert.equal(audited.length, 2)
})

test('student-aid execution refuses expired or wrong-step proposals', () => {
  const records = []
  const handlers = createStudentAidActionHandlers({ records, now: () => NOW })
  const unit = STUDENT_AID_ACTION_WORK_UNITS[0]
  const args = withStep(unit)
  assert.throws(() => handlers[unit]({ ...args, actor, grant: { expiresAt: NOW } }), { code: 'PROPOSAL_EXPIRED' })
  assert.throws(() => handlers[unit]({ ...args, step: { workUnitId: STUDENT_AID_ACTION_WORK_UNITS[1], payload: { action: 'request' } }, actor, grant: { expiresAt: args.proposal.expiresAt } }), { code: 'WORK_UNIT_MISMATCH' })
})

test('a student-aid proposal is gated by approval, expiry and replay protection, and writes approver metadata', () => {
  const records = []
  const events = []
  const handlers = createStudentAidActionHandlers({ records, audit: ({ event }) => events.push(event), now: () => '2026-11-03T00:00:00.000Z' })
  const step = { workUnitId: 'highered.student-aid.loan-decision', payload: { action: 'accept' } }
  const proposal = {
    id: 'proposal-1',
    status: 'approved',
    expiresAt: '2026-11-04T00:00:00.000Z',
    intent: { subject: { id: 'student-1' } },
    steps: [step],
    decision: { policyVersions: ['aid.v1'] },
    approvals: [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }],
  }
  const grant = { expiresAt: proposal.expiresAt, approvedBy: ['approver-1'] }

  assert.equal(handlers['highered.student-aid.loan-decision']({ proposal, step, actor: { id: 'staff-1' }, grant }).status, 'recorded')
  assert.equal(records.length, 1)
  assert.deepEqual(records[0].policyVersions, ['aid.v1'])
  assert.deepEqual(records[0].approvedBy, [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }])
  assert.equal(events[0].type, 'student-aid.action_recorded')
  assert.throws(() => handlers['highered.student-aid.loan-decision']({ proposal: { ...proposal, status: 'drafted' }, step, actor: { id: 'staff-1' }, grant }), (error) => error.code === 'NOT_APPROVED')
  assert.throws(() => handlers['highered.student-aid.loan-decision']({ proposal: { ...proposal, expiresAt: '2026-11-02T00:00:00.000Z' }, step, actor: { id: 'staff-1' }, grant: { ...grant, expiresAt: '2026-11-02T00:00:00.000Z' } }), (error) => error.code === 'PROPOSAL_EXPIRED')
  assert.throws(() => handlers['highered.student-aid.loan-decision']({ proposal, step, actor: { id: 'staff-1' }, grant }), (error) => error.code === 'ALREADY_EXECUTED')
})
