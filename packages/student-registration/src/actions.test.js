import assert from 'node:assert/strict'
import test from 'node:test'
import { createRegistrationActionHandlers, REGISTRATION_ACTION_WORK_UNITS } from './actions.js'

const NOW = '2026-11-04T09:00:00.000Z'
const proposal = (over = {}) => ({
  id: 'proposal-1', status: 'approved', expiresAt: '2026-11-05T09:00:00.000Z', intent: { subject: { id: 'student-1' } },
  steps: [], approvals: [{ actorId: 'approver-1', role: 'registrar', rationale: 'free text', at: NOW }],
  decision: { policyVersions: [{ policyId: 'policy.one', version: 2 }] }, ...over,
})
const withStep = (workUnitId, over = {}) => { const p = proposal(over); p.steps = [{ workUnitId, payload: { sectionId: 'SEC-1' } }]; return { proposal: p, step: p.steps[0] } }
const actor = { id: 'person-1' }

test('every beta propose unit of this module has an executor, and nothing else is handled', () => {
  const handlers = createRegistrationActionHandlers()
  assert.deepEqual(Object.keys(handlers).sort(), [...REGISTRATION_ACTION_WORK_UNITS].sort())
  assert.deepEqual([...REGISTRATION_ACTION_WORK_UNITS].sort(), ['highered.registration.override-request', 'highered.registration.registration-change', 'highered.registration.schedule-plan', 'highered.registration.waitlist'])
})

test('each executor records the decision with its policy versions and approvers, and audits it first', () => {
  const records = []
  const audited = []
  const handlers = createRegistrationActionHandlers({ records, audit: (event) => audited.push({ event, recorded: records.length }), now: () => NOW })
  for (const workUnitId of Object.keys(handlers)) {
    const { proposal: p, step } = withStep(workUnitId, { id: `proposal-${records.length + 1}` })
    const result = handlers[workUnitId]({ proposal: p, step, actor, grant: { expiresAt: p.expiresAt } })
    assert.equal(result.status, 'recorded')
    assert.deepEqual(result.approvedBy, [{ actorId: 'approver-1', role: 'registrar' }])
    assert.deepEqual(result.policyVersions, [{ policyId: 'policy.one', version: 2 }])
  }
  assert.equal(records.length, Object.keys(handlers).length)
  assert.equal(audited.length, records.length)
  assert.ok(audited.every(({ event, recorded }, index) => recorded === index && event.recordId === records[index].id && event.approvedBy.length === 1))
  assert.ok(records.every((record) => record.subjectId === 'student-1' && /^proposal-\d$/.test(record.proposalId) && !JSON.stringify(record).includes('free text')))
})

test('an unapproved, expired or already-executed proposal is refused and records nothing', () => {
  const records = []
  const handlers = createRegistrationActionHandlers({ records, now: () => NOW })
  const [workUnitId, handler] = Object.entries(handlers)[0]
  for (const status of ['drafted', 'awaiting_approval', 'rejected', 'expired', 'executed']) {
    const { proposal: p, step } = withStep(workUnitId, { status })
    assert.throws(() => handler({ proposal: p, step, actor, grant: { expiresAt: p.expiresAt } }), (error) => error.code === 'NOT_APPROVED', status)
  }
  const lapsed = withStep(workUnitId)
  assert.throws(() => handler({ ...lapsed, actor, grant: { expiresAt: NOW } }), (error) => error.code === 'PROPOSAL_EXPIRED')
  assert.throws(() => handler({ ...lapsed, actor, grant: {} , proposal: { ...lapsed.proposal, expiresAt: undefined, steps: lapsed.proposal.steps } }), (error) => error.code === 'PROPOSAL_EXPIRED')
  assert.equal(records.length, 0)
  const once = withStep(workUnitId)
  handler({ ...once, actor, grant: { expiresAt: once.proposal.expiresAt } })
  assert.throws(() => handler({ ...once, actor, grant: { expiresAt: once.proposal.expiresAt } }), (error) => error.code === 'ALREADY_EXECUTED')
  assert.equal(records.length, 1)
})

test('a handler refuses a step for another unit and a step that is not in the proposal', () => {
  const handlers = createRegistrationActionHandlers({ now: () => NOW })
  const [first, second] = Object.keys(handlers)
  const other = withStep(second)
  assert.throws(() => handlers[first]({ ...other, actor, grant: { expiresAt: other.proposal.expiresAt } }), (error) => error.code === 'WORK_UNIT_MISMATCH')
  const loose = withStep(first)
  assert.throws(() => handlers[first]({ proposal: loose.proposal, step: { ...loose.step }, actor, grant: { expiresAt: loose.proposal.expiresAt } }), (error) => error.code === 'STEP_NOT_IN_PROPOSAL')
})

test('a failed audit leaves no record, so the step can be tried again', () => {
  const records = []
  let broken = true
  const handlers = createRegistrationActionHandlers({ records, audit: () => { if (broken) throw new Error('ledger unavailable') }, now: () => NOW })
  const [workUnitId, handler] = Object.entries(handlers)[0]
  const args = withStep(workUnitId)
  assert.throws(() => handler({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } }), /ledger unavailable/)
  assert.equal(records.length, 0)
  broken = false
  assert.equal(handler({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } }).status, 'recorded')
})
