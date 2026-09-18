import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDiningPlanView, DINING_PLAN_VIEWS, normalizeDiningPlanState, renderDiningPlanStudio } from './dining-plan-studio.js'

test('dining studio leads with plan choice, balance, and accommodation support', () => {
  assert.deepEqual(DINING_PLAN_VIEWS.map((view) => view.id), ['plans', 'balance', 'accommodations'])
  assert.equal(normalizeDiningPlanState({ selectedPlan: 'commuter' }).selectedPlan, 'commuter')
  const block = buildDiningPlanView({ selectedPlan: 'block' })
  assert.equal(block.balance.meals, 47)
  assert.equal(block.locations.length, 3)
  assert.equal(block.balance.card, 24.8)
})

test('dining accommodation support does not expose or infer health details', () => {
  const html = renderDiningPlanStudio({ escapeHtml: String })
  assert.match(html, /This selection is not a charge/)
  assert.match(html, /does not diagnose, infer, or expose health information/)
})
