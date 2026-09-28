import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { createDegreeAuditRuleset, lockDegreeAuditRuleset } from './degree-audit-rulesets.js'
import { runEffectiveDegreeAudit } from './effective-degree-audit.js'

const lockedRuleset = ({ id = 'bsn-2027', effectiveFrom = '2027-01-01', effectiveTo = null } = {}) => lockDegreeAuditRuleset(createDegreeAuditRuleset({
  id, title: 'BSN 2027', institutionId: 'northstar', catalogReleaseId: 'fall-2027', effectiveFrom, effectiveTo,
  catalogReleaseSnapshot: { id: 'fall-2027', status: 'published', courses: [{ id: 'NUR-301', creditType: 'nursing' }] },
  academicPlans: [createAcademicPlan({
    id: 'bsn-plan', title: 'BSN', type: 'major', programId: 'BSN', catalogReleaseId: 'fall-2027',
    requirements: [{ id: 'total', label: '3 cumulative program credits', type: 'credit_minimum', minimumCredits: 3 }],
  })],
  metadata: { source: 'dean-approved' }, createdAt: '2027-01-01T00:00:00Z',
}), { actor: 'dean-lee', at: '2027-01-02T00:00:00Z' }).ruleset

test('degree audit resolves a student program and one locked effective ruleset before evaluation', () => {
  const ruleset = lockedRuleset({ effectiveTo: '2027-12-31' })
  const result = runEffectiveDegreeAudit({
    studentId: 'student-1', auditedAt: '2027-09-01T12:00:00Z', rulesets: [ruleset],
    programEnrollments: [{ id: 'program-enrollment-1', studentId: 'student-1', programId: 'BSN', effectiveFrom: '2027-08-01' }],
    attempts: [{ courseId: 'NUR-301', credits: 3, grade: 'B', status: 'completed' }],
  })
  assert.deepEqual(result.errors, [])
  assert.equal(result.context.academicPlanId, 'bsn-plan')
  assert.equal(result.audit.degreeAudit.plans[0].complete, true)
})

test('degree audit refuses a missing or ambiguous effective ruleset', () => {
  const enrollment = [{ studentId: 'student-1', programId: 'BSN', effectiveFrom: '2027-08-01' }]
  const missing = runEffectiveDegreeAudit({ studentId: 'student-1', auditedAt: '2027-09-01', programEnrollments: enrollment, rulesets: [] })
  assert.match(missing.errors[0], /no locked ruleset/)
  const first = lockedRuleset()
  const second = lockedRuleset({ id: 'bsn-2027-alt' })
  const ambiguous = runEffectiveDegreeAudit({ studentId: 'student-1', auditedAt: '2027-09-01', programEnrollments: enrollment, rulesets: [first, second] })
  assert.match(ambiguous.errors[0], /multiple locked rulesets/)
})
