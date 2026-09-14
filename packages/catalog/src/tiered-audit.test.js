import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { createAuditRuleTemplate, runTieredDegreeAudit } from './tiered-audit.js'

test('tiered audit calculates program and institution metrics before comparing their templates', () => {
  const major = createAcademicPlan({
    id: 'biology-major', title: 'Biology', type: 'major', programId: 'BIO', catalogReleaseId: 'fall-2026',
    requirements: [{ id: 'bio-course', label: 'Biology', type: 'course', courseIds: ['BIO-301'] }],
  })
  const templates = [
    createAuditRuleTemplate({ id: 'major-quality', title: 'Major quality', tier: 'academic_plan', scope: { kind: 'academic_plan', academicPlanId: 'biology-major' }, rules: [{ type: 'metric_minimum', metricId: 'gpa', value: 3 }] }),
    createAuditRuleTemplate({ id: 'institution-credit', title: 'Institution credits', tier: 'institution', scope: { kind: 'institution' }, rules: [
      { type: 'metric_minimum', metricId: 'credits_taken', value: 9 },
      { type: 'metric_minimum', metricId: 'credits_c_plus_or_better', value: 6 },
      { type: 'metric_maximum', metricId: 'credits_failed', value: 3 },
    ] }),
  ]
  const audit = runTieredDegreeAudit({
    academicPlans: [major], ruleTemplates: templates,
    attempts: [
      { courseId: 'BIO-301', credits: 3, grade: 'A', status: 'completed' },
      { courseId: 'MAT-101', credits: 3, grade: 'C+', status: 'completed' },
      { courseId: 'ENG-101', credits: 3, grade: 'F', status: 'completed' },
    ],
  })
  const majorResult = audit.tiers.find((tier) => tier.tier === 'academic_plan').results[0]
  const institutionResult = audit.tiers.find((tier) => tier.tier === 'institution').results[0]
  assert.equal(majorResult.metrics.gpa, 4)
  assert.equal(institutionResult.metrics.credits_taken, 9)
  assert.equal(institutionResult.metrics.credits_c_plus_or_better, 6)
  assert.equal(institutionResult.metrics.credits_failed, 3)
  assert.equal(institutionResult.satisfied, true)
})

test('grade-aware formulas count B-minus credits and non-major/non-elective Pass credits without inflating GPA', () => {
  const template = createAuditRuleTemplate({
    id: 'quality-credit', title: 'Quality credits', tier: 'institution', scope: { kind: 'institution' },
    creditFormulas: [{ id: 'b_minus_or_pass_outside_program', minimumLetterGrade: 'B-', passFail: { includePass: true, excludeFulfills: ['major', 'elective'] } }],
    rules: [{ type: 'metric_minimum', metricId: 'credits_formula_b_minus_or_pass_outside_program', value: 9 }],
  })
  const plan = createAcademicPlan({ id: 'major', title: 'Major', type: 'major', programId: 'M', catalogReleaseId: 'fall-2026', requirements: [{ id: 'required', label: 'Required', type: 'course', courseIds: ['MAJ-101'] }] })
  const audit = runTieredDegreeAudit({
    academicPlans: [plan], ruleTemplates: [template],
    catalogCourses: [
      { id: 'MAJ-101', fulfills: ['major'], countsTowardGpa: true },
      { id: 'ELC-101', fulfills: ['elective'], countsTowardGpa: false },
      { id: 'GEN-101', fulfills: ['gen_ed'], countsTowardGpa: false },
      { id: 'LOW-101', fulfills: ['gen_ed'], countsTowardGpa: true },
    ],
    attempts: [
      { courseId: 'MAJ-101', credits: 3, grade: 'B', status: 'completed' },
      { courseId: 'ELC-101', credits: 3, grade: 'B-', status: 'completed' },
      { courseId: 'GEN-101', credits: 3, grade: 'Pass', status: 'completed' },
      { courseId: 'LOW-101', credits: 3, grade: 'C+', status: 'completed' },
    ],
  })
  const result = audit.tiers.find((tier) => tier.tier === 'institution').results[0]
  assert.equal(result.metrics.credits_formula_b_minus_or_pass_outside_program, 9)
  assert.equal(result.metrics.gpa, 2.65)
  assert.equal(result.satisfied, true)
})
