import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOnboardingPlan } from './plan.js'

test('onboarding names solver settings, connection check and token rotation', () => {
  const item = buildOnboardingPlan().steps.find(({ id }) => id === 'configure.solver')
  assert.match(item.how, /SCHEDULE_SOLVER_URL/)
  assert.match(item.how, /SCHEDULE_SOLVER_TOKEN_REFERENCE/)
  assert.match(item.how, /revoke the old token/)
  assert.match(item.how, /unauthorised/)
})
