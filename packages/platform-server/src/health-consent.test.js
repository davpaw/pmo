import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness, TEST_POLICIES } from './test-harness.js'
import { SERVICES_POLICIES } from '../../../src/contracts/services-policies.js'
import { HEALTH_CONSENT_SCOPE } from '../../../src/contracts/student-health.js'

test('health reads use stored subject consent, reject forgery and stop on withdrawal', async () => {
  let reads=0
  const readHandlers = Object.fromEntries(['immunization', 'appointment'].map((name) => [`highered.student-health.${name}`, () => { reads++; return { found: true } }]))
  const h=createHarness({ seedPolicies:[TEST_POLICIES[0],...SERVICES_POLICIES],apiOptions:{ readHandlers } })
  for (const path of ['/v1/student-health/immunization','/v1/student-health/appointment']) {
    const refused=await h.call('student-1','GET',path,{ query:{ consentScopes:[HEALTH_CONSENT_SCOPE],consent:true } })
    assert.equal(refused.status,403); assert.equal(refused.body.error.code,'CONSENT_REQUIRED')
  }
  assert.equal(reads,0)
  assert.equal((await h.call('student-1','PUT','/v1/platform/consent',{ body:{ scopes:[HEALTH_CONSENT_SCOPE] } })).status,200)
  assert.equal((await h.call('student-1','GET','/v1/student-health/immunization')).status,200)
  assert.equal(reads,1)
  assert.equal((await h.call('admin-1','GET','/v1/student-health/immunization')).status,403)
  await h.call('student-1','PUT','/v1/platform/consent',{ body:{ scopes:[] } })
  assert.equal((await h.call('student-1','GET','/v1/student-health/immunization')).status,403)
  assert.equal(reads,1)
})

test('every health proposal requires stored consent and withdrawal closes pending review', async () => {
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...SERVICES_POLICIES] })
  const paths = ['appointment-request', 'secure-message', 'accommodation-note'].map((name) => `/v1/student-health/${name}`)
  for (const path of paths) {
    const refused = await h.call('student-1', 'POST', path, { body: { consentScopes: [HEALTH_CONSENT_SCOPE] } })
    assert.equal(refused.status, 409, path)
    assert.equal(refused.body.error.code, 'CONSENT_REQUIRED', path)
  }
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [HEALTH_CONSENT_SCOPE] } })
  const made = await h.call('student-1', 'POST', paths[2], { body: { payload: { kind: 'absence-note' } } })
  assert.equal(made.status, 202)
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [] } })
  const approved = await h.call('health-1', 'POST', `/v1/platform/proposals/${made.body.proposal.id}/approve`, { body: { rationale: 'Reviewed.' } })
  assert.equal(approved.status, 409)
  assert.equal(approved.body.error.code, 'CONSENT_WITHDRAWN')
})
