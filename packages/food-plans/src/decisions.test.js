import test from 'node:test'
import assert from 'node:assert/strict'
import { createDiningDecisionOwner } from './decisions.js'
import { createDiningService, createDiningReadHandlers } from './service.js'

test('the catalog is public plan facts, and a student records one plan choice that is replaced, never charged', () => {
  const catalog = createDiningReadHandlers()['highered.dining.plan-catalog']({})
  assert.equal(catalog.found, true)
  assert.ok(catalog.plans.length >= 2)
  assert.deepEqual(Object.keys(catalog.plans[0]).sort(), ['flexCents', 'id', 'name', 'priceCents', 'swipes'])
  assert.deepEqual(createDiningService().planCatalog(), catalog.plans)
  let tables = { diningAccounts: [{ studentId: 'S1', swipesRemaining: 5 }] }
  const owner = createDiningDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    tables = { ...tables, ...answer.tables }; return answer.result
  } }) })
  const choose = (payload, subject = 'S1') => owner.actionHandlers['highered.dining.plan-choice']({ payload, subject, actor: { id: subject } })
  const [first, second] = catalog.plans
  const base = { planId: first.id, housingStatus: 'housed', acceptedOfferRef: 'offer-1', offerDeadline: '2026-12-01T00:00:00Z' }
  assert.throws(() => choose({ ...base, planId: 'nope' }), { code: 'PLAN_NOT_OFFERED' })
  assert.throws(() => choose({ ...base, housingStatus: 'castle' }), { code: 'HOUSING_STATUS_INVALID' })
  assert.throws(() => choose({ ...base, acceptedOfferRef: '' }), { code: 'ACCEPTED_OFFER_REQUIRED' })
  assert.throws(() => choose({ ...base, offerDeadline: '2026-11-01T00:00:00Z' }), { code: 'OFFER_DEADLINE_PASSED' })
  assert.equal(tables.mealPlanChoices, undefined)
  const done = choose(base)
  assert.equal(done.priceCents, first.priceCents)
  assert.equal(done.evidenceRef, 'meal-plan-choice:S1:2026-11-06T12:00:00.000Z')
  choose({ ...base, planId: second.id })
  assert.equal(tables.mealPlanChoices.length, 1)
  assert.equal(tables.mealPlanChoices[0].planId, second.id)
  choose(base, 'S2')
  assert.equal(tables.mealPlanChoices.length, 2)
  assert.deepEqual(tables.diningAccounts, [{ studentId: 'S1', swipesRemaining: 5 }])
})
