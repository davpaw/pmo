import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultDataset } from '@highered/synthetic-data'
import {
  DEFAULT_ELIGIBILITY_RULE, TIMEFRAME_LIMITS, validateTimeframe, ELIGIBILITY_RULE_LIMITS, SMALL_COUNT, applyEligibilityRuleChange, createEligibilityReadHandlers, createEligibilityService, maskSmall, validateEligibilityRule,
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

/* ------------------------------------------------ timeframe, degree-audit counters and award terms */

const standingFixture = (options = {}, { credits = 100 } = {}) => {
  const base = defaultDataset()
  const rows = Array.from({ length: credits / 5 }, (_, index) => ({ studentId: 'A', courseId: `C${index}`, credits: 5, grade: 'B', points: 3 }))
  const awards = [
    { id: 'W1', studentId: 'A', aidYear: '2026-27', type: 'Scholarship', name: 'Merit Scholarship', amountCents: 100, status: 'accepted' },
    { id: 'W2', studentId: 'A', aidYear: '2026-27', type: 'Grant', name: 'State Grant', amountCents: 100, status: 'accepted' },
    { id: 'W3', studentId: 'A', aidYear: '2026-27', type: 'Grant', name: 'Pell Grant', amountCents: 100, status: 'declined' },
  ]
  return createEligibilityService({ ...base, tables: { ...base.tables, students: [{ id: 'A' }], transcripts: rows, aidAwards: awards, sapReviews: [] } }, options)
}

test('the maximum timeframe runs through the SAP engine: credits attempted over the limit are at risk', () => {
  assert.equal(standingFixture().eligibilityFor('A').status, 'meets')
  const within = standingFixture({ timeframe: { maxAttemptedCredits: 150 } }).eligibilityFor('A')
  assert.equal(within.status, 'meets')
  assert.deepEqual(within.measures.map((item) => item.id), ['gpa', 'pace', 'timeframe'])
  const over = standingFixture({ timeframe: { maxAttemptedCredits: 90 } }).eligibilityFor('A')
  assert.equal(over.status, 'at-risk')
  const measure = over.measures.find((item) => item.id === 'timeframe')
  assert.deepEqual([measure.expected, measure.actual, measure.met], [90, 100, false])
  assert.equal(standingFixture({ timeframe: { maxAttemptedCredits: 100 } }).eligibilityFor('A').status, 'meets')
})

test('the timeframe stays inside its limits', () => {
  assert.deepEqual(validateTimeframe({ maxAttemptedCredits: 180 }), [])
  for (const value of [0, TIMEFRAME_LIMITS.maxAttemptedCredits.max + 1, Number.NaN, '180', undefined]) {
    assert.equal(validateTimeframe({ maxAttemptedCredits: value }).length, 1, String(value))
    assert.throws(() => standingFixture({ timeframe: { maxAttemptedCredits: value } }), /maximum timeframe/)
  }
})

test('a degree-audit counter requirement reads the snapshot, and a measure the snapshot cannot supply is skipped and named', () => {
  const core = { id: 'core-credits', label: 'Core credits earned', source: { kind: 'counter', counterId: 'core', metric: 'credits' }, operator: 'gte', value: 12 }
  const short = standingFixture({ requirements: [core], progressSource: () => ({ counters: { core: { courses: 3, credits: 9 } } }) }).eligibilityFor('A')
  assert.equal(short.status, 'at-risk')
  assert.deepEqual(short.skipped, [])
  assert.equal(short.measures.find((item) => item.id === 'core-credits').actual, 9)
  const enough = standingFixture({ requirements: [core], progressSource: () => ({ counters: { core: { courses: 4, credits: 12 } } }) }).eligibilityFor('A')
  assert.equal(enough.status, 'meets')
  const missing = standingFixture({ requirements: [core], progressSource: () => null }).eligibilityFor('A')
  assert.equal(missing.status, 'meets')
  assert.deepEqual(missing.skipped, ['core-credits'])
  const tier = { id: 'gpa-tier', label: 'Institution GPA', source: { kind: 'tier', tier: 'institution', metric: 'gpa' }, operator: 'gte', value: 3.5 }
  assert.equal(standingFixture({ requirements: [tier], progressSource: () => ({ tiers: { institution: { gpa: 3.1 } } }) }).eligibilityFor('A').status, 'at-risk')
})

test('renewal uses each award its own terms, then the kind of award, then the institution rule', () => {
  const terms = { 'Merit Scholarship': { minGpa: 3.4 }, Grant: { minPace: 100 } }
  const renewal = standingFixture({ renewalTerms: terms }).renewalFor('A')
  const byName = Object.fromEntries(renewal.awards.map((award) => [award.name, award]))
  assert.deepEqual(Object.keys(byName), ['Merit Scholarship', 'State Grant'])
  assert.deepEqual([byName['Merit Scholarship'].status, byName['Merit Scholarship'].terms.source, byName['Merit Scholarship'].terms.minGpa, byName['Merit Scholarship'].margins.gpa], ['at-risk', 'award', 3.4, -0.4])
  assert.deepEqual([byName['State Grant'].status, byName['State Grant'].terms.source, byName['State Grant'].terms.minPace], ['meets', 'kind', 100])
  assert.equal(byName['State Grant'].terms.minGpa, DEFAULT_ELIGIBILITY_RULE.minGpa)
  assert.equal(renewal.status, 'meets')
  assert.ok('gpa' in renewal.margins)
  const plain = standingFixture().renewalFor('A')
  assert.deepEqual(plain.awards.map((award) => award.terms.source), ['institution', 'institution'])
})

test('renewal terms that break the limits are refused when the service is made', () => {
  assert.throws(() => standingFixture({ renewalTerms: { 'Merit Scholarship': { minGpa: 4.5 } } }), /Merit Scholarship/)
  assert.throws(() => standingFixture({ renewalTerms: { Grant: { minPace: -1 } } }), /Grant/)
})
