import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SAP_THRESHOLDS, SAP_TERM_LIMITS, createInstitutionSapPolicies, resolveSapThresholds, sapEligibilityOptions } from './money-policies.js'

const requirement = { id: 'major-credits', label: 'Credits toward the major', source: { kind: 'counter', counterId: 'major', metric: 'credits' }, operator: 'gte', value: 12 }

test('the default rule is unchanged, and a rule without extras carries none', () => {
  assert.deepEqual(resolveSapThresholds(), DEFAULT_SAP_THRESHOLDS)
  assert.deepEqual(resolveSapThresholds({ minGpa: 2.5 }), { minGpa: 2.5, minPace: 67 })
  const options = sapEligibilityOptions()
  assert.deepEqual(options.rule, DEFAULT_SAP_THRESHOLDS)
  assert.equal(options.timeframe, null)
  assert.deepEqual([...options.requirements], [])
  assert.deepEqual(options.renewalTerms, {})
})

test('the maximum timeframe, extra requirements and renewal terms are accepted within their limits', () => {
  const rule = resolveSapThresholds({
    minGpa: 2.2, maxAttemptedCredits: 180, requirements: [requirement],
    renewalTerms: { 'Merit Scholarship': { minGpa: 3.2 }, Grant: { minPace: 75 } },
  })
  assert.equal(rule.maxAttemptedCredits, 180)
  assert.equal(rule.requirements[0].id, 'major-credits')
  assert.deepEqual(rule.renewalTerms['Merit Scholarship'], { minGpa: 3.2 })
  const options = sapEligibilityOptions(rule)
  assert.deepEqual(options.rule, { minGpa: 2.2, minPace: 67 })
  assert.deepEqual(options.timeframe, { maxAttemptedCredits: 180 })
  assert.equal(options.requirements.length, 1)
  assert.ok(Object.isFrozen(rule) && Object.isFrozen(rule.requirements) && Object.isFrozen(rule.renewalTerms))
})

test('a value outside the limits, or a field the policy does not know, is refused', () => {
  const { min, max } = SAP_TERM_LIMITS.maxAttemptedCredits
  for (const value of [min - 1, max + 1, Number.NaN, '180', Infinity]) assert.throws(() => resolveSapThresholds({ maxAttemptedCredits: value }), /maximum timeframe/, String(value))
  const bad = [
    { requirements: 'major' },
    { requirements: Array.from({ length: SAP_TERM_LIMITS.requirements.max + 1 }, (_, index) => ({ ...requirement, id: `r-${index}` })) },
    { requirements: [{ ...requirement, id: 'gpa' }] },
    { requirements: [{ ...requirement, id: 'timeframe' }] },
    { requirements: [requirement, requirement] },
    { requirements: [{ ...requirement, operator: 'between' }] },
    { requirements: [{ ...requirement, value: '12' }] },
    { requirements: [{ ...requirement, label: '' }] },
    { requirements: [{ ...requirement, source: { kind: 'counter', metric: 'credits' } }] },
    { requirements: [{ ...requirement, source: { kind: 'progress', metric: 'cumulativeGpa', counterId: 'x' } }] },
    { requirements: [{ ...requirement, source: { kind: 'file', metric: 'credits' } }] },
    { requirements: [{ ...requirement, extra: true }] },
    { renewalTerms: [] },
    { renewalTerms: { Merit: {} } },
    { renewalTerms: { Merit: { minGpa: 4.5 } } },
    { renewalTerms: { Merit: { minPace: 101 } } },
    { renewalTerms: { Merit: { maxGpa: 3 } } },
    { renewalTerms: { __proto__x: 1 } },
    { renewalTerms: Object.fromEntries(Array.from({ length: SAP_TERM_LIMITS.renewalTerms.max + 1 }, (_, index) => [`Award ${index}`, { minGpa: 3 }])) },
    { tuition: 1 },
  ]
  for (const input of bad) assert.throws(() => resolveSapThresholds(input), TypeError, JSON.stringify(input).slice(0, 80))
  assert.throws(() => resolveSapThresholds(JSON.parse('{"renewalTerms":{"__proto__":{"minGpa":3}}}')), TypeError)
})

test('the extra settings do not change the policies seeded for GPA and pace', () => {
  const plain = createInstitutionSapPolicies({ minGpa: 2.4, minPace: 70 })
  const extended = createInstitutionSapPolicies({ minGpa: 2.4, minPace: 70, maxAttemptedCredits: 180, requirements: [requirement], renewalTerms: { Grant: { minPace: 75 } } })
  assert.deepEqual(extended.map((item) => item.conditions), plain.map((item) => item.conditions))
  assert.deepEqual(extended.map((item) => item.id), ['institution.sap.gpa', 'institution.sap.pace'])
})
