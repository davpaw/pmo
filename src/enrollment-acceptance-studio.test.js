import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ACCEPTANCE_SCENARIOS,
  ACCEPTANCE_STUDIO_VIEWS,
  buildAcceptanceForecast,
  normalizeAcceptanceStudioState,
  renderAcceptanceStudio,
} from './enrollment-acceptance-studio.js'

test('acceptance planning uses a compact class plan with simulations and traces as drill-downs', () => {
  assert.deepEqual(ACCEPTANCE_STUDIO_VIEWS.map((view) => view.id), ['plan', 'simulation', 'rules'])
  assert.equal(normalizeAcceptanceStudioState({ target: 10, capacity: 9000 }).target, 100)
  assert.equal(normalizeAcceptanceStudioState({ target: 10, capacity: 9000 }).capacity, 5000)
})

test('acceptance forecast exposes target and capacity pressure deterministically', () => {
  const forecast = buildAcceptanceForecast({ target: 640, capacity: 600, scenario: 'need-aware' })
  assert.equal(forecast.projected, 648)
  assert.equal(forecast.capacityDelta, -48)
  assert.equal(forecast.status, 'Capacity review required')
  assert.equal(ACCEPTANCE_SCENARIOS.length, 3)
})

test('acceptance UI states that cohort forecasts cannot determine individual aid or admission', () => {
  const html = renderAcceptanceStudio({ escapeHtml: String })
  assert.match(html, /Forecast, not fate/)
  assert.match(html, /no band changes a person’s admission outcome or aid eligibility/)
  assert.match(html, /Self-reported second choice/)
})
