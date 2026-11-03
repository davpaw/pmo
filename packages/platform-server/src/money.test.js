import test from 'node:test'
import assert from 'node:assert/strict'
import { MONEY_POLICIES } from '../../../src/contracts/money-policies.js'
import { createFinanceReadHandlers } from '../../finance-operations/src/index.js'
import { createStudentAidReadHandlers } from '../../student-aid/src/index.js'
import { createEligibilityReadHandlers } from '../../aid-eligibility/src/index.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const money = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...MONEY_POLICIES],
  apiOptions: { factsProvider: () => ({ server: { account: { balanceCents: 90000, installmentsValid: true }, eligibility: { newlyAtRiskPct: 1 } } }), readHandlers: { ...createFinanceReadHandlers(), ...createStudentAidReadHandlers(), ...createEligibilityReadHandlers() } },
})

const REASON = 'Helping with a billing question'
const STUDENT = 'S1000001'

test('a student reads only their own account; staff need a stated reason', async () => {
  const h = money()
  for (const path of ['/v1/finances/account-balance', '/v1/student-aid/aid-summary', '/v1/aid-eligibility/eligibility']) {
    assert.equal((await h.call('student-1', 'GET', path)).status, 200, path)
  }
  const unreasoned = await h.call('accounts-1', 'GET', '/v1/finances/account-balance', { query: { subject: STUDENT } })
  assert.ok([400, 403].includes(unreasoned.status), String(unreasoned.status))
  const reasoned = await h.call('accounts-1', 'GET', '/v1/finances/account-balance', { query: { subject: STUDENT, accessReason: REASON } })
  assert.equal(reasoned.status, 200)
  assert.equal((await h.call('student-2', 'GET', '/v1/finances/account-balance', { query: { subject: STUDENT } })).status, 403)
})

test('the aid director cannot read another student’s account', async () => {
  const h = money()
  const result = await h.call('aid-director-1', 'GET', '/v1/finances/account-balance', { query: { subject: STUDENT, accessReason: REASON } })
  assert.ok([403, 404].includes(result.status), String(result.status))
})

test('a payment plan waits for student accounts, and the student who asked cannot approve it', async () => {
  const h = money()
  const made = await h.call('student-1', 'POST', '/v1/finances/payment-plan', { body: { summary: 'Please set up four monthly payments.', payload: { installments: 4 } } })
  assert.equal(made.status, 202)
  const url = `/v1/platform/proposals/${made.body.proposal.id}`
  assert.equal((await h.call('student-1', 'POST', `${url}/approve`, { body: { rationale: 'Mine.' } })).status, 403)
  assert.ok([403, 404].includes((await h.call('aid-1', 'POST', `${url}/approve`, { body: { rationale: 'Not mine.' } })).status))
  assert.equal((await h.call('accounts-1', 'POST', `${url}/approve`, { body: { rationale: 'Within terms.' } })).body.proposal.status, 'approved')
})

test('aid appeals and eligibility exceptions go to a financial-aid reviewer', async () => {
  const h = money()
  for (const path of ['/v1/student-aid/aid-appeal', '/v1/aid-eligibility/exception-review']) {
    const made = await h.call('student-1', 'POST', path, { body: { summary: 'My circumstances changed.' } })
    assert.equal(made.status, 202, path)
    const url = `/v1/platform/proposals/${made.body.proposal.id}`
    assert.ok([403, 404].includes((await h.call('accounts-1', 'POST', `${url}/approve`, { body: { rationale: 'Not mine.' } })).status), path)
    assert.equal((await h.call('aid-1', 'POST', `${url}/approve`, { body: { rationale: 'Reviewed.' } })).body.proposal.status, 'approved', path)
  }
})

test('a rule change goes to the aid director, not the reviewer who proposed it', async () => {
  const h = money()
  const made = await h.call('aid-1', 'POST', '/v1/aid-eligibility/rule-simulation', { body: { summary: 'Raise the GPA threshold to 2.5.' } })
  assert.equal(made.status, 202)
  const url = `/v1/platform/proposals/${made.body.proposal.id}`
  assert.equal((await h.call('aid-1', 'POST', `${url}/approve`, { body: { rationale: 'Mine.' } })).status, 403)
  assert.equal((await h.call('aid-director-1', 'POST', `${url}/approve`, { body: { rationale: 'Effect understood.' } })).body.proposal.status, 'approved')
})

test('money read units are listed as implemented and answer through the API', async () => {
  const h = money()
  const listing = (await h.call('admin-1', 'GET', '/v1/platform/work-units')).body.workUnits
  for (const id of ['highered.finances.account-balance', 'highered.student-aid.aid-summary', 'highered.student-aid.disbursement',
    'highered.aid-eligibility.eligibility', 'highered.aid-eligibility.renewal', 'highered.finances.refund', 'highered.finances.tax-document']) {
    assert.equal(listing.find((unit) => unit.id === id).implemented, true, id)
  }
  for (const path of ['/v1/finances/refund', '/v1/finances/tax-document']) {
    const own = await h.call('student-1', 'GET', path)
    assert.equal(own.status, 200, `${path} ${JSON.stringify(own.body)}`)
    assert.equal(own.body.data.found, false, 'the demonstration data has no refunds or tax forms, and the answer says so')
    assert.equal((await h.call('student-2', 'GET', path, { query: { subject: 'student-1' } })).status, 403, `${path}: another student is refused`)
    assert.ok([400, 403].includes((await h.call('accounts-1', 'GET', path, { query: { subject: STUDENT } })).status), `${path}: staff need a stated reason`)
    assert.equal((await h.call('accounts-1', 'GET', path, { query: { subject: STUDENT, accessReason: REASON } })).status, 200, `${path}: staff with a reason`)
  }
})
