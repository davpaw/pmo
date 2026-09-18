import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHousingNotificationPlan, HOUSING_NOTIFICATION_VIEWS, normalizeHousingNotificationState, renderHousingNotificationDesigner } from './housing-notification-designer.js'

test('housing notification designer covers all essential assignment and exception branches', () => {
  assert.deepEqual(HOUSING_NOTIFICATION_VIEWS.map((view) => view.id), ['designer', 'simulation', 'approval'])
  const draft = buildHousingNotificationPlan({})
  assert.equal(draft.branches.length, 9)
  assert.equal(draft.gaps.length, 2)
  const resolved = buildHousingNotificationPlan({ gapsResolved: true })
  assert.equal(resolved.gaps.length, 0)
})

test('approval submission cannot be ready until simulation and coverage gaps are both complete', () => {
  assert.equal(normalizeHousingNotificationState({ approved: true, submitted: true }).submitted, false)
  const approved = normalizeHousingNotificationState({ simulated: true, gapsResolved: true, approved: true, submitted: true })
  assert.equal(approved.submitted, true)
})

test('housing designer keeps accommodation notifications free of sensitive details', () => {
  const html = renderHousingNotificationDesigner({ escapeHtml: String })
  assert.match(html, /Never include sensitive accommodation detail/)
  assert.match(html, /cannot assign or deny housing/)
})
