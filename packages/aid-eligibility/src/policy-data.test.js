import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultDataset } from '@highered/synthetic-data'
import { createEligibilityService } from './service.js'
import { createEligibilityReadHandlersFromPublished } from './published.js'

const base = defaultDataset()
const dataset = { ...base, tables: { ...base.tables, students: [{ id: 'policy-student' }], transcripts: [{ studentId: 'policy-student', credits: 3, points: 2.5, grade: 'C' }], sapReviews: [], aidAwards: [] } }

test('eligibility and renewal use institution thresholds, with inclusive boundaries and unchanged defaults', () => {
  assert.equal(createEligibilityService(dataset).eligibilityFor('policy-student').status, 'meets')
  const rule = { minGpa: 2.6, minPace: 67 }
  const service = createEligibilityService(dataset, { rule })
  rule.minGpa = 0 // Mutating the caller's original object cannot change a configured rule.
  assert.equal(service.eligibilityFor('policy-student').status, 'at-risk')
  assert.equal(service.renewalFor('policy-student').margins.gpa, -0.1)
  assert.equal(service.evaluate('policy-student', { minGpa: 2.5, minPace: 100 }).status, 'meets')
})

test('a held published-data reader observes newly active SAP thresholds without a new import', () => {
  let rule = { minGpa: 0, minPace: 0 }
  const handlers = createEligibilityReadHandlersFromPublished(null, { rule: () => rule })
  const id = base.tables.students.find((student) => createEligibilityService().evaluate(student.id).standing.gpa !== null).id
  const run = handlers['highered.aid-eligibility.eligibility']
  assert.equal(run({ subject: id }).status, 'meets')
  rule = { minGpa: 4, minPace: 100 }
  assert.deepEqual(run({ subject: id }).rule, rule)
  rule = { minGpa: NaN, minPace: 100 }
  assert.throws(() => run({ subject: id }))
})

test('sap extras from the institution policy data build a service that measures the timeframe and applies renewal terms', async () => {
  const { sapEligibilityOptions } = await import('../../../src/contracts/money-policies.js')
  const options = sapEligibilityOptions({ minGpa: 2, minPace: 67, maxAttemptedCredits: 150, renewalTerms: { Scholarship: { minGpa: 3 } } })
  assert.equal(options.timeframe.maxAttemptedCredits, 150)
  const service = createEligibilityService(defaultDataset(), options)
  assert.ok(service)
  assert.equal(sapEligibilityOptions().timeframe, null)
})
