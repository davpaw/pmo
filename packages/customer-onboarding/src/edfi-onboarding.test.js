import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOnboardingPlan, validatePlan } from './plan.js'
test('onboarding includes Ed-Fi reference settings, read access, connection check and rotation', () => {
  const plan = buildOnboardingPlan()
  assert.deepEqual(validatePlan(plan), [])
  const item = plan.steps.find((step) => step.id === 'configure.edfi')
  for (const key of ['EDFI_BASE_URL', 'EDFI_CLIENT_ID', 'EDFI_CLIENT_SECRET', 'vault://', 'read-only', 'checkEdFiConnection', 'delete the old key']) assert.ok(item.how.includes(key), key)
})
