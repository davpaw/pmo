import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_DINING_RULE, applyDiningRuleChange, createDiningReadHandlers, createDiningService, maskSmallDining } from './index.js'

const service = createDiningService()
const [account] = service.tables.diningAccounts

test('a student sees their balance and where they stand against the term', () => {
  const balance = service.balanceFor(account.studentId)
  assert.ok(['on-pace', 'running-low', 'underused', 'not-applicable'].includes(balance.pace))
  assert.equal(typeof balance.termProgressPct, 'number')
  assert.equal(service.balanceFor('S0'), null)
})

test('a tighter tolerance flags at least as many accounts', () => {
  assert.ok(service.runningLowCount({ paceTolerancePct: 5 }) >= service.runningLowCount({ paceTolerancePct: 40 }))
})

test('the pace summary is counts with small groups as a floor and no student id', () => {
  const pace = service.pace()
  assert.doesNotMatch(JSON.stringify(pace), /S1\d{6}/)
  assert.equal(maskSmallDining(2), 'fewer than 5')
  assert.equal(maskSmallDining(0), 0)
})

test('the tolerance stays between five and forty whole percent', () => {
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 4 }).ok, false)
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 41 }).ok, false)
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 7.5 }).ok, false)
  assert.equal(applyDiningRuleChange(DEFAULT_DINING_RULE, { paceTolerancePct: 20 }).rule.paceTolerancePct, 20)
})

test('the read handler answers for the subject only', () => {
  const handlers = createDiningReadHandlers(service)
  assert.equal(handlers['highered.dining.meal-plan-balance']({ subject: account.studentId }).found, true)
  assert.equal(handlers['highered.dining.meal-plan-balance']({ subject: 'S0' }).found, false)
})
