import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { apiRequests } from './api.js'

test('server consent controls reflect returned scopes and preserve unknown grants for explicit revocation', () => {
  const markup = toHtml(apiRequests.render('consent', { scopes: ['ai-context:guidance', 'college:extra'] }, {}))
  assert.match(markup, /value="ai-context:guidance" checked/)
  assert.match(markup, /value="college:extra" checked/)
  assert.doesNotMatch(markup, /value="ai-context:financial" checked/)
})
test('request operations stay inside their owning endpoints', () => {
  assert.equal(apiRequests.allows('/v1/platform/proposals/p1/approve', 'POST'), true)
  assert.equal(apiRequests.allows('/v1/platform/proposals/p1/execute', 'POST'), true)
  assert.equal(apiRequests.allows('/v1/platform/policies/p1/publish', 'POST'), false)
  assert.equal(apiRequests.allows('/v1/platform/consent', 'GET'), false)
})
