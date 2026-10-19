import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_ELIGIBILITY_RULE, ELIGIBILITY_RULE_LIMITS, SMALL_COUNT, applyEligibilityRuleChange, createEligibilityReadHandlers, createEligibilityService, maskSmall, validateEligibilityRule,
} from './index.js'

const service = createEligibilityService()
const ids = service.tables.students.map((item) => item.id)

test('eligibility explains every measure and uses the SAP engine for the verdict', () => {
  const results = ids.map((id) => service.eligibilityFor(id)).filter((item) => item.status !== 'no-coursework')
  assert.ok(results.some((item) => item.status === 'meets'))
  for (const result of results) {
    assert.ok(result.measures.length > 0)
    assert.equal(result.status === 'meets', result.measures.every((measure) => measure.met))
  }
  assert.equal(service.eligibilityFor('S-none'), null)
})

test('a stricter rule never clears anyone and a looser rule never newly flags anyone', () => {
  const stricter = service.simulate(DEFAULT_ELIGIBILITY_RULE, { minGpa: 3.5, minPace: 90 })
  assert.equal(stricter.newlyClear, 0)
  assert.equal(stricter.basis, 'modeled')
  const looser = service.simulate(DEFAULT_ELIGIBILITY_RULE, { minGpa: 0, minPace: 0 })
  assert.equal(looser.newlyAtRisk, 0)
  const same = service.simulate(DEFAULT_ELIGIBILITY_RULE, DEFAULT_ELIGIBILITY_RULE)
  assert.equal(same.newlyAtRisk, 0)
  assert.equal(same.newlyClear, 0)
})

test('small counts are shown as a floor, not exactly', () => {
  assert.equal(maskSmall(0), 0)
  assert.equal(maskSmall(SMALL_COUNT - 1), `fewer than ${SMALL_COUNT}`)
  assert.equal(maskSmall(SMALL_COUNT), SMALL_COUNT)
  assert.equal(Object.keys(service.simulate(DEFAULT_ELIGIBILITY_RULE, { minGpa: 3, minPace: 80 })).includes('raw'), false)
})

test('the rule stays inside its limits and NaN is refused', () => {
  assert.deepEqual(validateEligibilityRule(DEFAULT_ELIGIBILITY_RULE), [])
  assert.equal(applyEligibilityRuleChange(DEFAULT_ELIGIBILITY_RULE, { minGpa: ELIGIBILITY_RULE_LIMITS.minGpa.max + 0.1 }).ok, false)
  assert.equal(applyEligibilityRuleChange(DEFAULT_ELIGIBILITY_RULE, { minPace: -1 }).ok, false)
  assert.equal(applyEligibilityRuleChange(DEFAULT_ELIGIBILITY_RULE, { minGpa: Number.NaN }).ok, false)
  const changed = applyEligibilityRuleChange(DEFAULT_ELIGIBILITY_RULE, { minGpa: 2.5 })
  assert.equal(changed.ok, true)
  assert.equal(changed.rule.minGpa, 2.5)
  assert.equal(changed.rule.minPace, DEFAULT_ELIGIBILITY_RULE.minPace)
})

test('renewal lists only renewable awards with the margin on each measure', () => {
  const withRenewable = ids.map((id) => service.renewalFor(id)).find((item) => item.awards.length)
  assert.ok(withRenewable)
  assert.ok(withRenewable.awards.every((award) => ['Scholarship', 'Grant'].includes(award.type)))
  assert.ok('gpa' in withRenewable.margins && 'pace' in withRenewable.margins)
})

test('the review summary is counts only and the handlers answer for one person', () => {
  assert.equal(JSON.stringify(service.reviewSummary()).includes('S1000'), false)
  const handlers = createEligibilityReadHandlers(service)
  assert.deepEqual(Object.keys(handlers).sort(), ['highered.aid-eligibility.eligibility', 'highered.aid-eligibility.renewal'])
  for (const handler of Object.values(handlers)) {
    assert.equal(handler({ subject: ids[0] }).found, true)
    assert.equal(handler({ subject: 'S-none' }).found, false)
  }
})
