import test from 'node:test'
import assert from 'node:assert/strict'
import { SERVICES_POLICIES } from './services-policies.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'
import { SUPPORT_APPOINTMENT_CONSENT_SCOPE, SUPPORT_APPOINTMENT_UNITS, SUPPORT_CONSENT_REQUIRED } from './support-appointment-consent.js'

// Step 8.27.46: the named scope, and the college policy that requires it before a request reaches the deciding staff.
test('the scope is a valid consent scope name and the units are the registered support requests', () => {
  assert.match(SUPPORT_APPOINTMENT_CONSENT_SCOPE, /^[a-z][a-z0-9-]*(:[a-z0-9-]+){0,3}$/)
  assert.equal(SUPPORT_CONSENT_REQUIRED, 'CONSENT_REQUIRED')
  for (const id of SUPPORT_APPOINTMENT_UNITS) assert.ok(GW_MCP_WORK_UNIT_REGISTRY.some((unit) => unit.id === id), id)
})

test('the college policy requires the scope for the three requests, so no consent is assumed in code', () => {
  const policy = SERVICES_POLICIES.find((item) => item.id === 'support.appointment-requests.consent')
  assert.ok(policy)
  assert.deepEqual([policy.kind, policy.effect, policy.consentScope], ['consent', 'require_consent', SUPPORT_APPOINTMENT_CONSENT_SCOPE])
  assert.deepEqual(policy.appliesTo.workUnitIds, [...SUPPORT_APPOINTMENT_UNITS])
  assert.ok(policy.objective && policy.explanation)
})
