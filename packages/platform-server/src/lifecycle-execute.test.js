import test from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createHarness, ACTORS, START, TEST_POLICIES } from './test-harness.js'
import { withAuthContext, credentialHash } from './auth-context.js'

test('self-service lifecycle execution still requires trusted MFA, own subject and current consent', async t => {
  let h, runs = 0
  const unit = 'highered.enrollment.acceptance'
  const policy = createPolicy({ id: 'test.lifecycle-consent', kind: 'consent', effect: 'require_consent', consentScope: 'records-release', effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [unit] }, explanation: 'Institution requires consent for this test.' })
  h = createHarness({ seedPolicies: [TEST_POLICIES[0], policy], apiOptions: {
    authenticator: { authenticate(headers) {
      const id = Object.keys(h.tokens).find(id => headers.authorization === `Bearer ${h.tokens[id]}`)
      if (!id) return null
      return withAuthContext({ ...ACTORS.find(actor => actor.id === id), kind: 'person' }, { key: credentialHash('bearer', headers.authorization.slice(7)), kind: 'session', issuedAt: START, stepUpAt: START })
    } }, actionHandlers: { [unit]: () => { runs++; return { recordId: 'offer' } } },
  } })
  t.after(() => rmSync(h.dir, { recursive: true, force: true }))
  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'] } })).status, 200)
  const made = await h.call('student-1', 'POST', '/v1/enrollment/acceptance', { body: { payload: { decision: 'accept', expectedRevision: 'observed' } } })
  assert.equal(made.status, 202, JSON.stringify(made.body))
  const id = made.body.proposal.id
  if (made.body.proposal.status !== 'approved') assert.equal((await h.call('admin-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Independent review' } })).status, 200)
  assert.ok([403, 404].includes((await h.call('student-2', 'POST', `/v1/platform/proposals/${id}/execute`, { body: {} })).status))
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [] } })
  const refused = await h.call('student-1', 'POST', `/v1/platform/proposals/${id}/execute`, { body: {} })
  assert.equal(refused.status, 409, JSON.stringify(refused.body))
  assert.equal(refused.body.error.code, 'CONSENT_WITHDRAWN')
  assert.equal(runs, 0)
})
