import test from 'node:test'
import assert from 'node:assert/strict'
import { FRONT_DOOR_POLICIES } from '../src/contracts/front-door-policies.js'
import { ACADEMIC_POLICIES } from '../src/contracts/academic-policies.js'
import { MONEY_POLICIES } from '../src/contracts/money-policies.js'
import { SERVICES_POLICIES } from '../src/contracts/services-policies.js'
import { CAMPUS_POLICIES } from '../src/contracts/campus-policies.js'
import { REPORTS_POLICIES } from '../src/contracts/reports-policies.js'
import { MODULE_DESIGNS } from '../src/contracts/module-designs.js'
import { createPolicy } from '../src/contracts/policy.js'
import { evaluatePolicies } from '../packages/policy-engine/src/index.js'

const allow = createPolicy({ id: 'test-human-adoption', kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-01-01', explanation: 'A person adopts every proposal.' })
const check = (policies, workUnitId, server, payload = {}, approvals = []) => evaluatePolicies({ policies: [allow, ...policies], proposal: { steps: [{ workUnitId, payload }] }, context: { server, approvals }, now: '2026-10-26T12:00:00Z' })
const roles = (decision) => decision.requiredApprovals.map((item) => item.role)

test('campaign policy uses the actual per-kind audience limit and workforce approver', () => {
  const run = (pool, size, limit) => check(FRONT_DOOR_POLICIES, 'highered.recruiting.campaign', { recruiting: { pool, audienceSize: size, autoSendBelow: limit } })
  assert.deepEqual(roles(run('prospects', 199, 200)), ['recruiter'])
  assert.deepEqual(roles(run('prospects', 200, 200)), ['enrollment-manager'])
  assert.deepEqual(roles(run('prospects', 49, 50)), ['recruiter'])
  assert.deepEqual(roles(run('prospects', 50, 50)), ['enrollment-manager'])
  assert.deepEqual(roles(run('prospects', 1, 0)), ['enrollment-manager'])
  assert.deepEqual(roles(run('candidates', 1, 0)), ['talent-lead'])
  assert.equal(run('prospects', 1, 200).executable, false, 'below-limit manager routing never permits unattended action')
  assert.equal(check(FRONT_DOOR_POLICIES, 'highered.recruiting.campaign', {}).outcome, 'deny')
})

test('curriculum changes switch from committee to dean at the inclusive boundary', () => {
  const run = (newlyRequired) => check(ACADEMIC_POLICIES, 'highered.programs.requirement-change', { programs: { newlyRequired } })
  assert.deepEqual(roles(run(9)), ['curriculum-committee'])
  assert.deepEqual(roles(run(10)), ['dean'])
  assert.equal(run(undefined).outcome, 'deny')
})

test('catalog, scenario, financial-plan and aid-impact gates enforce each boundary and fail closed', () => {
  const cases = [
    [ACADEMIC_POLICIES, 'highered.catalog.release-publication', { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 1 } }, {}, { catalog: { isDraft: true, openConflicts: 1, courseDropPct: 1 } }],
    [ACADEMIC_POLICIES, 'highered.schedule-optimizer.scenario-approval', { schedule: { hardViolations: 0, unassignedPct: 2 } }, {}, { schedule: { hardViolations: 0, unassignedPct: 2.01 } }],
    [MONEY_POLICIES, 'highered.finances.payment-plan', { account: { balanceCents: 50000, installmentsValid: true } }, { installments: 4 }, { account: { balanceCents: 49999, installmentsValid: true } }],
    [MONEY_POLICIES, 'highered.aid-eligibility.rule-simulation', { eligibility: { newlyAtRiskPct: 5 } }, {}, { eligibility: { newlyAtRiskPct: 5.01 } }],
  ]
  for (const [policies, unit, valid, payload, invalid] of cases) {
    assert.equal(check(policies, unit, valid, payload).outcome, 'require_approval', unit)
    assert.equal(check(policies, unit, invalid, payload).outcome, 'deny', unit)
    assert.equal(check(policies, unit, {}, payload).outcome, 'deny', unit)
  }
  assert.equal(check(ACADEMIC_POLICIES, 'highered.catalog.release-publication', { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 1.01 } }).outcome, 'deny')
  assert.equal(check(ACADEMIC_POLICIES, 'highered.schedule-optimizer.scenario-approval', { schedule: { hardViolations: 1, unassignedPct: 0 } }).outcome, 'deny')
  const account = { account: { balanceCents: 50000, installmentsValid: true } }
  for (const installments of [1, 5]) assert.equal(check(MONEY_POLICIES, 'highered.finances.payment-plan', account, { installments }).outcome, 'deny')
  assert.equal(check(MONEY_POLICIES, 'highered.finances.payment-plan', { account: { balanceCents: 50000, installmentsValid: false } }, { installments: 2.5 }).outcome, 'deny')
})

for (const [id, unit, namespace, field, low, high] of [
  ['support.wait-rule', 'highered.support.case-status', 'support', 'daysOpen', 7, 8],
  ['housing.accessible-reserve', 'highered.housing.available-rooms', 'housing', 'openAccessible', 2, 1],
  ['dining.pace-tolerance', 'highered.dining.meal-plan-balance', 'dining', 'absolutePaceGapPct', 15, 15.01],
  ['parking.crowded-threshold', 'highered.parking.availability', 'parking', 'occupancyPct', 89.99, 90],
  ['safety.escalation-window', 'highered.safety.incident-status', 'safety', 'hoursLate', 23.99, 24],
]) test(`${id}: a published threshold classifies exceptions without changing read authorization`, () => {
  const policies = [...SERVICES_POLICIES, ...CAMPUS_POLICIES]
  assert.deepEqual(check(policies, unit, { [namespace]: { [field]: low } }).signals, [])
  assert.equal(check(policies, unit, { [namespace]: { [field]: high } }).signals[0].policyId, id)
  assert.equal(check(policies, unit, {}).signals[0].status, 'unavailable')
})

test('ID issuance checks both required access systems, with unknown synchronization reported as unavailable', () => {
  const run = (identity) => check(SERVICES_POLICIES, 'highered.identity.credential-status', { identity })
  assert.deepEqual(run({ housingSynced: true, diningSynced: true }).signals, [])
  assert.equal(run({ housingSynced: true, diningSynced: false }).signals[0].status, 'flagged')
  assert.equal(run({}).signals[0].status, 'unavailable')
})

test('report author separation uses trusted version ownership even when someone else requests publication', () => {
  const run = (authorId, actorId) => check(REPORTS_POLICIES, 'highered.reports.report-build', { report: { authorId } }, {}, [{ actorId, role: 'data-steward' }])
  assert.equal(run('author', 'author').executable, false)
  assert.equal(run('author', 'independent-steward').executable, true)
  assert.equal(run(undefined, 'independent-steward').executable, false)
})

test('all thirteen step 4.7.2 gaps are removed from the module design record', () => {
  assert.equal(JSON.stringify(MODULE_DESIGNS).includes('"4.7.2"'), false)
})
