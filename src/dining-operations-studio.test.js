import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DINING_OPERATIONS_VIEWS,
  buildDiningOperationsReview,
  normalizeDiningOperationsState,
  renderDiningOperationsStudio,
} from './dining-operations-studio.js'

test('dining operations keeps provider imports separate from student dining data', () => {
  assert.deepEqual(DINING_OPERATIONS_VIEWS.map((view) => view.id), ['intake', 'exceptions', 'catalog'])
  const review = buildDiningOperationsReview({ selectedId: 'location-hours', validatedIds: ['location-hours'], stagedIds: ['location-hours'] })
  assert.equal(review.validation.valid, true)
  assert.equal(review.freshness.fresh, true)
  assert.match(review.change, /Oak Dining Hall/)
  assert.equal(normalizeDiningOperationsState({ selectedId: 'not-a-feed' }).selectedId, 'location-hours')
})

test('dining operations blocks stale provider data from publish', () => {
  const review = buildDiningOperationsReview({ selectedId: 'stale-market-status', validatedIds: ['stale-market-status'] })
  assert.equal(review.validation.valid, true)
  assert.equal(review.freshness.fresh, false)
  assert.match(renderDiningOperationsStudio({ escapeHtml: String }), /student balance and accommodation data are never included/i)
})
