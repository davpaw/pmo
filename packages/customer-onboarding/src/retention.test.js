import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOnboardingPlan } from './plan.js'
test('onboarding carries retention location, registrar approval and legal-hold rehearsal', () => {
  const plan = buildOnboardingPlan({}),
    text = JSON.stringify(plan)
  for (const term of [
    'PLATFORM_RETENTION_SCHEDULE_FILE',
    'registrar',
    'legal-hold suspension',
    'new revision',
    'offline tests',
  ])
    assert.ok(text.toLowerCase().includes(term.toLowerCase()), term)
})
