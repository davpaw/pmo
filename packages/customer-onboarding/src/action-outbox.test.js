import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOnboardingPlan } from './plan.js'

test('onboarding explains the outbox: workflow, consent, idempotency, alerts, retry and rotation', () => {
  const step = buildOnboardingPlan({}).steps.find((s) => s.id === 'integrate.action-outbox')
  assert.ok(step)
  for (const term of ['vault', 'HIGHERED_OUTBOX_URL', 'HIGHERED_OUTBOX_TOKEN', 'HIGHERED_OUTBOX_CONSENT', 'idempotencyKey', 'not_configured', '/v1/platform/outbox', 'retry', 'revoke', 'free text']) assert.ok(step.how.includes(term), term)
  assert.ok(step.dependsOn.includes('deploy.gwmcp') && step.dependsOn.includes('deploy.platform'))
  assert.equal(step.support, 'ready')
})
