import test from 'node:test'
import assert from 'node:assert/strict'

import { buildCatalogDiscoveryView, getNextCatalogQuestion } from './experience.js'

test('catalog discovery starts with one learner decision, not a transactional action', () => {
  const next = getNextCatalogQuestion()
  assert.equal(next.id, 'catalog_intent')
  assert.equal(next.options.length, 4)
  assert.equal(next.options.some((option) => /pay|register/i.test(option.label)), false)
})

test('cost guidance asks only for the detail that changes the estimate', () => {
  assert.equal(getNextCatalogQuestion({ intent: 'estimate_cost', academicContext: { academicPlans: [{ id: 'BSN' }] } }).id, 'cost_course')
  assert.equal(getNextCatalogQuestion({
    intent: 'estimate_cost',
    academicContext: { academicPlans: [{ id: 'BSN' }] },
    selectedCourse: { id: 'BIO-220' },
  }).id, 'cost_section')
})

test('the compact catalog view exposes planning handoffs but no transaction', () => {
  const view = buildCatalogDiscoveryView({ selectedCourse: { id: 'BIO-220' } })
  assert.deepEqual(view.visibleSections, ['course_summary', 'fit_reason', 'cost_estimate'])
  assert.deepEqual(view.excludedActions, ['reserve_seat', 'submit_registration', 'pay_now'])
})
