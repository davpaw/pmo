import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOnboardingPlan } from './plan.js'
test('onboarding explains each connection, consent, failure, retry and rotation', () => {
  const plan = buildOnboardingPlan({})
  const step = plan.steps.find((s) => s.id === 'integrate.campus-connections')
  assert.ok(step)
  for (const term of ['vault', 'consent', 'idempotencyKey', 'revoke', 'MarketCircle', 'not', 'tickAndDeliver']) assert.ok(step.how.includes(term), term)
  assert.ok(step.dependsOn.includes('deploy.gwmcp'))
})
