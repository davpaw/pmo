import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOnboardingPlan } from './plan.js'

test('onboarding explains notifications: workflow, consent, quiet hours, idempotency, retry and rotation', () => {
  const step = buildOnboardingPlan({}).steps.find((s) => s.id === 'integrate.notifications')
  assert.ok(step)
  for (const term of ['vault', 'HIGHERED_NOTIFY_URL', 'HIGHERED_NOTIFY_TOKEN', 'HIGHERED_NOTIFY_CONSENT', 'idempotencyKey', 'not_configured', 'notifications:email', 'notifications:sms', 'quiet hours', '/v1/platform/notifications', 'retry', 'revoke', 'free text']) assert.ok(step.how.includes(term), term)
  assert.ok(step.dependsOn.includes('deploy.gwmcp') && step.dependsOn.includes('deploy.platform'))
  assert.equal(step.support, 'ready')
})
