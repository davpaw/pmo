import test from 'node:test'
import assert from 'node:assert/strict'
import { ADMISSIONS_EVALUATION_POLICIES, admissionsCohortAnalytics, admissionsScoringRubric, evaluateAdmissionsApplication, runAdmissionsEvaluationWorkflow } from './evaluation.js'

const app = (id, overrides = {}) => ({ id, gpa: 3.5, intendedMajor: 'Computer Science', documents: { transcript: true, essay: true, recommendation: true }, sex: 'female', race: 'asian', location: 'Western PA', ...overrides })

test('three evaluation policies and GPA produce a traceable 130-point rubric', () => {
  assert.equal(ADMISSIONS_EVALUATION_POLICIES.length, 3)
  const result = evaluateAdmissionsApplication(app('APP-1'))
  assert.equal(result.score, 126)
  assert.equal(result.complete, true)
  assert.equal(admissionsScoringRubric().maximum, 130)
})

test('missing evidence lowers the score and scheduled workflow runs for every school', () => {
  const missing = evaluateAdmissionsApplication(app('APP-2', { documents: { transcript: true, essay: false, recommendation: true } }))
  assert.equal(missing.complete, false)
  assert.equal(missing.score, 96)
  const runs = runAdmissionsEvaluationWorkflow({ applications: [app('APP-1')], now: '2026-12-10T12:00:00.000Z' })
  assert.equal(runs.length, 4)
  assert.ok(runs.every(run => run.runId && run.cadence === 'daily' && run.policyVersions.length === 3))
})

test('cohort analytics rank by score and suppress buckets below 10', () => {
  const applications = Array.from({ length: 12 }, (_, index) => app(`APP-${index + 1}`, { sex: index < 8 ? 'female' : 'male', race: 'asian', location: 'Western PA' }))
  const analytics = admissionsCohortAnalytics({ applications, minimumVisibleCount: 10 })
  assert.equal(analytics.ranked.length, 12)
  assert.equal(analytics.sex.find(item => item.label === 'female').count, null)
  assert.equal(analytics.sex.find(item => item.label === 'female').suppressed, true)
  assert.equal(analytics.race.find(item => item.label === 'asian').count, 12)
  assert.equal(analytics.location.find(item => item.label === 'Western PA').count, 12)
})
