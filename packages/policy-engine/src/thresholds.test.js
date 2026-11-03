import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy } from '../../../src/contracts/policy.js'
import { evaluateCondition, evaluatePolicies } from './evaluate.js'

const UNIT = 'highered.schedule-optimizer.scheduler-handoff'
const base = { id: 'dual-review', title: 'Two offices review', kind: 'approval_threshold', effect: 'require_approval', approverRoles: ['registrar', 'scheduler'], effectiveFrom: '2026-01-01', explanation: 'Both offices decide.' }
const run = (approvals) => evaluatePolicies({ policies: [createPolicy({ ...base, id: 'human-adoption', kind: 'autonomy', effect: 'allow', approverRoles: undefined }), createPolicy(base)], proposal: { steps: [{ workUnitId: UNIT }] }, context: { approvals }, now: '2026-10-26T12:00:00Z' })

test('strict numeric boundaries do not coerce missing, boolean, blank or object facts to zero', () => {
  const condition = { source: { path: 'n' }, operator: 'gt', value: 7 }
  assert.equal(evaluateCondition(condition, { n: 7 }).status, 'unmet')
  assert.equal(evaluateCondition(condition, { n: 7.1 }).status, 'met')
  assert.equal(evaluateCondition({ ...condition, operator: 'lt' }, { n: 7 }).status, 'unmet')
  for (const n of [null, undefined, true, false, '', ' ', [], {}, NaN, Infinity]) assert.equal(evaluateCondition(condition, { n }).status, 'missing')
  assert.equal(evaluateCondition({ source: { path: 'id' }, operator: 'equals', value: '01' }, { id: '1' }).status, 'unmet')
  assert.equal(evaluateCondition({ source: { path: 'ok' }, operator: 'equals', value: true }, { ok: 1 }).status, 'unmet')
  assert.equal(evaluateCondition(condition, Object.create({ n: 99 })).status, 'missing')
})

test('two distinct people must satisfy a multi-office policy, even when one holds both roles', () => {
  assert.equal(run([]).executable, false)
  const one = [{ actorId: 'dual-role', role: 'registrar' }, { actorId: 'dual-role', role: 'scheduler' }]
  assert.equal(run(one).executable, false)
  assert.equal(run([...one, { actorId: 'other', role: 'registrar' }]).executable, true, 'matching must move the multi-role person to the only slot they can fill')
  assert.equal(run([{ actorId: 'registrar', role: 'registrar' }, { actorId: 'scheduler', role: 'scheduler', kind: 'agent' }]).executable, false)
})

test('an exception flag reports threshold and unavailable evidence without granting write authority', () => {
  const policy = createPolicy({ id: 'wait', kind: 'eligibility', effect: 'flag', effectiveFrom: '2026-01-01', explanation: 'Waiting too long.', appliesTo: { workUnitIds: ['highered.support.case-status'], effects: ['read'] }, conditions: [{ source: { path: 'server.days' }, operator: 'gt', value: 7 }] })
  const check = (server, unit = 'highered.support.case-status') => evaluatePolicies({ policies: [policy], proposal: { steps: [{ workUnitId: unit }] }, context: { server } })
  assert.deepEqual(check({ days: 7 }).signals, [])
  assert.equal(check({ days: 8 }).signals[0].status, 'flagged')
  assert.equal(check({}).signals[0].status, 'unavailable')
  assert.equal(check({}).outcome, 'allow', 'an unavailable classification does not hide the person’s own case')
  assert.equal(check({ days: 8 }, 'highered.support.referral').executable, false)
})

test('each step sees its own trusted metrics in a composite proposal', () => {
  const p = createPolicy({ ...base, approverRoles: undefined, approverRole: 'registrar', appliesTo: { workUnitIds: [UNIT] }, conditions: [{ source: { path: 'server.count' }, operator: 'gte', value: 10 }] })
  const result = evaluatePolicies({ policies: [p], proposal: { steps: [{ workUnitId: UNIT }, { workUnitId: UNIT }] }, context: { serverByStep: [{ count: 9 }, { count: 10 }] } })
  assert.equal(result.trace.filter((item) => item.policyId === p.id)[0].applied, false)
  assert.equal(result.trace.filter((item) => item.policyId === p.id)[1].applied, true)
})
