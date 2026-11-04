import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMPUS_POLICIES } from '../../../src/contracts/campus-policies.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

test('the authenticated API refuses an unapproved message and dispatches an approved one once across restarts', async () => {
  let sent = 0
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...CAMPUS_POLICIES], apiOptions: { deliveryHandlers: { 'highered.campus-life.campus-message': async ({ grant }) => { assert.equal(grant.status, 'approved'); sent++; return { ok: true } } } } })
  const made = await h.call('moderator-1', 'POST', '/v1/campus-life/campus-message', { body: { payload: { action: 'publish', title: 'Picnic', body: 'Join us', audience: 'all-students' } } })
  const id = made.body.proposal.id
  const path = `/v1/platform/proposals/${id}`
  assert.ok([403, 409].includes((await h.call('affairs-1', 'POST', `${path}/deliver`, { body: {} })).status))
  assert.equal(sent, 0)
  assert.equal((await h.call('affairs-1', 'POST', `${path}/approve`, { body: { rationale: 'Reviewed' } })).status, 200)
  assert.equal((await h.call('moderator-1', 'POST', `${path}/deliver`, { body: {} })).status, 403)
  assert.equal((await h.call('affairs-1', 'POST', `${path}/deliver`, { body: {} })).body.delivery.status, 'accepted')
  assert.equal(sent, 1)
  h.restart()
  assert.equal((await h.call('affairs-1', 'POST', `${path}/deliver`, { body: {} })).body.delivery.status, 'accepted')
  assert.equal(sent, 1)
})
