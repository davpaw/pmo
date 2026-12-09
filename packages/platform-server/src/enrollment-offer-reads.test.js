import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness, TEST_POLICIES } from './test-harness.js'
import { FRONT_DOOR_POLICIES } from '../../../src/contracts/front-door-policies.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'

// Step 8.9.15: the contextual offer read for an assigned advisor and for admissions staff, with the owner's answer stubbed.

const PATH = '/v1/enrollment/offer'
const REASON = 'Advising meeting'
const OFFERS = { 'student-1': { found: true, offerId: 'offer-1', status: 'open', depositCents: 50000, deadline: '2027-05-01', smsConsent: { active: false }, tasks: {} } }
const h = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES],
  apiOptions: { readHandlers: { 'highered.enrollment.offer': ({ subject }) => OFFERS[subject] ?? { found: false, message: 'No enrollment offer is on file.' } } },
})

test('an assigned advisor reads the offer with a reason, or is told none is on file', async () => {
  const api = h()
  const read = await api.call('advisor-1', 'GET', PATH, { query: { subject: 'student-1', accessReason: REASON } })
  assert.equal(read.status, 200)
  assert.equal(read.body.data.status, 'open')
  const none = await api.call('advisor-1', 'GET', PATH, { query: { subject: 'student-2', accessReason: REASON } })
  assert.equal(none.status, 200)
  assert.equal(none.body.data.found, false)
  assert.equal((await api.call('advisor-1', 'GET', PATH, { query: { subject: 'student-1' } })).status, 400, 'a reason is required')
})

test('an unassigned student is refused with no offer data, the refusal is audited, and nothing is written', async () => {
  const api = h()
  const refused = await api.call('advisor-1', 'GET', PATH, { query: { subject: 'S-not-assigned', accessReason: REASON } })
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'CROSS_SUBJECT_DENIED')
  assert.doesNotMatch(JSON.stringify(refused.body), /offer-1|50000/)
  assert.ok(api.api.audit.entries().some((entry) => /^access\./.test(entry.event.type)), 'the refused read is audited')
  const proposals = await api.call('admin-1', 'GET', '/v1/platform/proposals')
  assert.equal((proposals.body.proposals || []).length, 0)
})

test('an admissions director reads a permitted offer with a reason; an admissions reader cannot, whatever the shell shows', async () => {
  const api = h()
  const director = await api.call('director-1', 'GET', PATH, { query: { subject: 'student-1', accessReason: REASON } })
  assert.equal(director.status, 200)
  assert.equal(director.body.data.offerId, 'offer-1')
  for (const query of [{ subject: 'student-1', accessReason: REASON }, {}]) {
    const refused = await api.call('reader-1', 'GET', PATH, { query })
    assert.equal(refused.status, 403)
    assert.doesNotMatch(JSON.stringify(refused.body), /offer-1|50000/)
  }
})
