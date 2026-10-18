import assert from 'node:assert/strict'
import test from 'node:test'
import { createFoodPlansService } from './index.js'

const service = createFoodPlansService()

test('food plans answer from the synthetic dataset', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
})

test('plans carry integer-cent prices', () => {
  const plans = service.plans()
  assert.equal(plans.length, 4)
  assert.ok(plans.every((plan) => Number.isInteger(plan.priceCents) && Number.isInteger(plan.flexCents)))
})

test('an account resolves its plan and never overspends it', () => {
  const [{ studentId }] = service.tables.diningAccounts
  const account = service.account(studentId)
  assert.ok(account.swipesRemaining <= account.plan.swipes)
  assert.ok(account.flexRemainingCents <= account.plan.flexCents)
  assert.equal(service.account('S0'), null)
})

test('pace reports the elapsed share of the term', () => {
  const pace = service.pace()
  assert.ok(pace.termProgress > 0 && pace.termProgress < 1)
  assert.ok(Number.isInteger(pace.aheadOfPace))
})
