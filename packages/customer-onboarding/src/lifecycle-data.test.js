import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildOnboardingPlan } from './plan.js'
import { lifecycleDataPlan } from './lifecycle-data.js'
test('onboarding names every lifecycle store, existing source and private field without new credentials', () => {
  const plan = lifecycleDataPlan()
  assert.equal(plan.length, 5)
  assert.deepEqual(buildOnboardingPlan().data.lifecycle, plan)
  const setup = fs.readFileSync(new URL('../../setup-orchestrator/src/database-adapter.js', import.meta.url), 'utf8')
  for (const item of plan) {
    assert.ok(setup.includes(item.store), item.store)
    assert.ok(item.fields.length >= 3)
    assert.deepEqual(item.credentials, [])
    assert.match(item.privacy, /Private/)
  }
  assert.match(plan.find(item => item.owner === 'enrollment').note, /not a payment/)
})
