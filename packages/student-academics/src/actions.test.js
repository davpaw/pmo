import assert from 'node:assert/strict'
import test from 'node:test'
import { createAcademicsActionHandlers, createAcademicsActionRecords, ACADEMICS_ACTION_WORK_UNITS } from './actions.js'

const NOW = '2026-11-04T09:00:00.000Z'
const proposal = (over = {}) => ({
  id: 'proposal-1', status: 'approved', expiresAt: '2026-11-05T09:00:00.000Z', intent: { subject: { id: 'student-1' } },
  steps: [], approvals: [{ actorId: 'approver-1', role: 'registrar', rationale: 'free text', at: NOW }],
  decision: { policyVersions: [{ policyId: 'policy.one', version: 2 }] }, ...over,
})
const withStep = (workUnitId, over = {}) => { const p = proposal(over); p.steps = [{ workUnitId, payload: { sectionId: 'SEC-1' } }]; return { proposal: p, step: p.steps[0] } }
const actor = { id: 'person-1' }

test('durable records retain all academics decisions and replay guards, and never start empty on corruption', () => {
  const values = new Map()
  let locked = false
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { assert.equal(locked, true); values.set(key, value) },
    withLock: (_key, run) => { locked = true; try { return run() } finally { locked = false } } }
  const open = () => createAcademicsActionRecords({ storage })
  const records = open()
  const handlers = createAcademicsActionHandlers({ records, now: () => NOW })
  const calls = ACADEMICS_ACTION_WORK_UNITS.map((unit, index) => ({ ...withStep(unit, { id: `persist-${index}` }), actor }))
  for (const call of calls) handlers[call.step.workUnitId]({ ...call, grant: { expiresAt: call.proposal.expiresAt } })
  const reopened = open()
  assert.equal(reopened.read().length, calls.length)
  const snapshot = reopened.read(); snapshot[0].payload.sectionId = 'tampered'
  assert.equal(reopened.read()[0].payload.sectionId, 'SEC-1')
  const again = createAcademicsActionHandlers({ records: reopened, now: () => NOW })
  for (const call of calls) assert.throws(() => again[call.step.workUnitId]({ ...call, grant: { expiresAt: call.proposal.expiresAt } }), { code: 'ALREADY_EXECUTED' })
  const key = [...values.keys()][0]
  const valid = values.get(key)
  for (const bad of ['{broken', 'null', '{}', '[{}]', JSON.stringify([...JSON.parse(valid), JSON.parse(valid)[0]])]) {
    values.set(key, bad)
    assert.throws(open, { code: 'ACTION_STORE_UNREADABLE' })
  }
  values.set(key, valid)
  assert.throws(() => createAcademicsActionRecords({ storage, failed: () => true }), { code: 'ACTION_STORE_UNREADABLE' })
  assert.throws(() => createAcademicsActionRecords({ storage: { ...storage, getItem: () => { throw new Error('private contents') } } }), (error) => error.code === 'ACTION_STORE_UNREADABLE' && !error.message.includes('private contents'))
})

test('durable execution rereads under its owner lock and never succeeds on a lost write', () => {
  const values = new Map()
  let loseWrite = false
  let locked = false
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { assert.equal(locked, true); if (!loseWrite) values.set(key, value) },
    withLock: (key, run) => { assert.equal(key, 'academics-actions-v1'); locked = true; try { return run() } finally { locked = false } },
  }
  const first = createAcademicsActionHandlers({ records: createAcademicsActionRecords({ storage }), now: () => NOW })
  const second = createAcademicsActionHandlers({ records: createAcademicsActionRecords({ storage }), now: () => NOW })
  const unit = ACADEMICS_ACTION_WORK_UNITS[0]
  const args = { ...withStep(unit), actor }
  loseWrite = true
  assert.throws(() => first[unit](args), { code: 'ACTION_STORE_UNAVAILABLE' })
  assert.equal(values.size, 0)
  loseWrite = false
  first[unit](args)
  assert.throws(() => second[unit](args), { code: 'ALREADY_EXECUTED' })
  values.set('academics-actions-v1', '{corrupt-after-start')
  assert.throws(() => second[unit]({ ...withStep(unit, { id: 'another' }), actor }), { code: 'ACTION_STORE_UNREADABLE' })
})

test('every beta propose unit of this module has an executor, and nothing else is handled', () => {
  const handlers = createAcademicsActionHandlers()
  assert.deepEqual(Object.keys(handlers).sort(), [...ACADEMICS_ACTION_WORK_UNITS].sort())
  assert.deepEqual([...ACADEMICS_ACTION_WORK_UNITS].sort(), ['highered.academics.academic-plan', 'highered.academics.advisor-appointment', 'highered.academics.learning-support'])
})

test('each executor records the decision with its policy versions and approvers, and audits it first', () => {
  const records = []
  const audited = []
  const handlers = createAcademicsActionHandlers({ records, audit: (event) => audited.push({ event, recorded: records.length }), now: () => NOW })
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
  const handlers = createAcademicsActionHandlers({ records, now: () => NOW })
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
  const handlers = createAcademicsActionHandlers({ now: () => NOW })
  const [first, second] = Object.keys(handlers)
  const other = withStep(second)
  assert.throws(() => handlers[first]({ ...other, actor, grant: { expiresAt: other.proposal.expiresAt } }), (error) => error.code === 'WORK_UNIT_MISMATCH')
  const loose = withStep(first)
  assert.throws(() => handlers[first]({ proposal: loose.proposal, step: { ...loose.step }, actor, grant: { expiresAt: loose.proposal.expiresAt } }), (error) => error.code === 'STEP_NOT_IN_PROPOSAL')
})

test('a failed audit leaves no record, so the step can be tried again', () => {
  const records = []
  let broken = true
  const handlers = createAcademicsActionHandlers({ records, audit: () => { if (broken) throw new Error('ledger unavailable') }, now: () => NOW })
  const [workUnitId, handler] = Object.entries(handlers)[0]
  const args = withStep(workUnitId)
  assert.throws(() => handler({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } }), /ledger unavailable/)
  assert.equal(records.length, 0)
  broken = false
  assert.equal(handler({ ...args, actor, grant: { expiresAt: args.proposal.expiresAt } }).status, 'recorded')
})
