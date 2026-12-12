import assert from 'node:assert/strict'
import test from 'node:test'
import { createRecruitingService, createPopulationCohortService } from './index.js'
import { createPopulationManifest } from '@highered/synthetic-data'

const service = createRecruitingService()

test('cohort preview translates a recruiting prompt into a governed structured filter', () => {
  const preview = service.cohortPreview({
    domain: 'recruiting',
    prompt: 'Show international prospects from website source',
    selectedFields: ['id', 'territory', 'source', 'stage'],
  })
  assert.equal(preview.ok, true)
  assert.equal(preview.domain, 'recruiting')
  assert.deepEqual(preview.filter, { territory: 'International', source: 'Website inquiry' })
  assert.ok(preview.count >= 0)
  assert.ok(Array.isArray(preview.sample))
  assert.ok(preview.sample.every((row) => Object.keys(row).every((field) => ['id', 'territory', 'source', 'stage'].includes(field))))
  assert.ok(Array.isArray(preview.notices) && preview.notices.length > 0)
})

test('cohort preview refuses blocked personal or protected-field prompts', () => {
  const refused = service.cohortPreview({ domain: 'recruiting', prompt: 'Find prospects by name and email address' })
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'POLICY_REFUSAL')
})

test('publishing cohorts stores reusable ids and increments version for republish', () => {
  const preview = service.cohortPreview({ domain: 'recruiting', prompt: 'Western PA prospects from campus visit' })
  assert.equal(preview.ok, true)

  const first = service.publishCohort({ name: 'Western Visits', previewResult: preview })
  const second = service.publishCohort({ name: 'Western Visits v2', previewResult: preview })

  assert.equal(first.ok, true)
  assert.equal(second.ok, true)
  assert.equal(first.cohort.id, second.cohort.id)
  assert.equal(first.cohort.version, 1)
  assert.equal(second.cohort.version, 2)

  const fetched = service.cohortById(first.cohort.id)
  assert.equal(fetched.found, true)
  assert.equal(fetched.cohort.id, first.cohort.id)
})

test('preview map projection reports explicit missing-location coverage counts', () => {
  const recruiting = service.cohortPreview({ domain: 'recruiting', prompt: 'show all prospects' })
  assert.equal(recruiting.ok, true)
  assert.ok(recruiting.map.coverage.total >= recruiting.map.coverage.mapped)
  assert.ok(recruiting.map.coverage.total >= recruiting.map.coverage.missing)
  assert.equal(recruiting.map.coverage.mapped + recruiting.map.coverage.missing, recruiting.map.coverage.total)

  const reports = service.cohortPreview({ domain: 'reports', prompt: 'show fa26 term rows' })
  assert.equal(reports.ok, true)
  assert.equal(reports.map.coverage.mapped, 0)
  assert.equal(reports.map.coverage.missing, reports.map.coverage.total)
})

test('population cohort preview reuses recruiting filtering with protected small-slice suppression', () => {
  const population = createPopulationManifest()
  const cohorts = createPopulationCohortService(population)
  const workStudy = cohorts.preview({ role: 'student', cohort: 'workStudy', threshold: 10 })
  assert.equal(workStudy.ok, true)
  assert.equal(workStudy.count, 500)
  assert.equal(workStudy.suppressed, false)
  assert.equal(workStudy.sample[0].synthetic, true)

  const impossible = cohorts.preview({ role: 'applicant', cohort: 'workStudy', threshold: 10 })
  assert.equal(impossible.ok, true)
  assert.equal(impossible.count, 0)
  assert.equal(impossible.suppressed, true)

  assert.equal(cohorts.preview({ role: 'unknown', cohort: 'all', threshold: 10 }).code, 'INVALID_COHORT_FILTER')
})
