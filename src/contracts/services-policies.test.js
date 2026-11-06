import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_REVIEW_RULE, REVIEW_RULE_LIMITS, SERVICES_POLICIES, resolveReviewRule, reviewRuleErrors, validateServicesPolicies } from './services-policies.js'

test('the services policies validate', () => {
  assert.deepEqual(validateServicesPolicies(SERVICES_POLICIES), [])
})

test('the review cadence has fixed limits and the defaults sit inside them', () => {
  assert.deepEqual(REVIEW_RULE_LIMITS.intervalDays, { min: 30, max: 365 })
  assert.deepEqual(REVIEW_RULE_LIMITS.graceDays, { min: 0, max: 30 })
  assert.deepEqual(reviewRuleErrors(DEFAULT_REVIEW_RULE), [])
  assert.ok(Object.isFrozen(REVIEW_RULE_LIMITS) && Object.isFrozen(REVIEW_RULE_LIMITS.intervalDays))
})

test('a named cadence field replaces its default; the rest is kept', () => {
  assert.equal(resolveReviewRule(), DEFAULT_REVIEW_RULE)
  assert.equal(resolveReviewRule(null), DEFAULT_REVIEW_RULE)
  assert.deepEqual(resolveReviewRule({ intervalDays: 180 }), { intervalDays: 180, graceDays: 14 })
  assert.deepEqual(resolveReviewRule({ intervalDays: 30, graceDays: 0 }), { intervalDays: 30, graceDays: 0 })
  assert.deepEqual(resolveReviewRule({ intervalDays: 365, graceDays: 30 }), { intervalDays: 365, graceDays: 30 })
  assert.ok(Object.isFrozen(resolveReviewRule({ graceDays: 3 })))
})

test('a cadence outside the limits, with unknown fields, or not an object is refused', () => {
  for (const bad of [{ intervalDays: 29 }, { intervalDays: 366 }, { graceDays: -1 }, { graceDays: 31 }, { intervalDays: 60.5 }, { intervalDays: '90' }, { intervalDays: Number.NaN }, { surprise: 1 }, [], 'weekly', 7]) {
    assert.throws(() => resolveReviewRule(bad), TypeError, JSON.stringify(bad))
  }
  assert.equal(DEFAULT_REVIEW_RULE.intervalDays, 90, 'the defaults are not changed in place')
})
