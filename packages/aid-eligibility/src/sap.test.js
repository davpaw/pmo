import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateSatisfactoryAcademicProgress,
  createSapAcademicProgressSnapshot,
  createSapPolicy,
} from './sap.js'

test('SAP consumes degree-audit tier metrics and local category counters without awarding aid', () => {
  const policy = createSapPolicy({
    id: 'undergrad-sap', title: 'Undergraduate SAP', effectiveFrom: '2026-08-01',
    requirements: [
      { id: 'gpa', source: { kind: 'tier', tier: 'institution', metric: 'gpa' }, operator: 'gte', value: 2 },
      { id: 'pace', source: { kind: 'tier', tier: 'institution', metric: 'credits_passed' }, operator: 'gte', value: 12 },
      { id: 'major-progress', source: { kind: 'counter', counterId: 'major_core', metric: 'courses' }, operator: 'gte', value: 2 },
    ],
  })
  const academicProgress = { tiers: { institution: { gpa: 2.4, credits_passed: 15 } }, counters: { major_core: { courses: 2, credits: 6 } } }
  const result = calculateSatisfactoryAcademicProgress({ policy, academicProgress })
  assert.equal(result.status, 'meets_policy')
  assert.match(result.decisionBoundary, /eligibility, awards, and disbursements/)
})

test('SAP snapshot uses the relevant plan counters from a tiered degree audit', () => {
  const tieredAudit = {
    auditedAt: '2026-09-13T10:00:00Z',
    tiers: [
      { tier: 'academic_plan', results: [{ scope: { kind: 'academic_plan', academicPlanId: 'bsn' }, metrics: { gpa: 3.2 } }] },
      { tier: 'institution', results: [{ scope: { kind: 'institution' }, metrics: { gpa: 3.1, credits_passed: 28 } }] },
    ],
    degreeAudit: { plans: [{ academicPlanId: 'bsn', counters: [{ id: 'clinical', courses: 2, credits: 7 }] }] },
  }
  const result = createSapAcademicProgressSnapshot({ tieredAudit, academicPlanId: 'bsn' })
  assert.deepEqual(result.errors, [])
  assert.equal(result.snapshot.tiers.institution.gpa, 3.1)
  assert.equal(result.snapshot.counters.clinical.credits, 7)
})
