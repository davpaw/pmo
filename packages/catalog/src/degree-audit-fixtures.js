import { createAcademicPlan } from './program-requirements.js'
import { createAuditRuleTemplate, runTieredDegreeAudit } from './tiered-audit.js'

const corePlan = ({ counters = [], requirements } = {}) => createAcademicPlan({
  id: 'bsn-major', title: 'BSN', type: 'major', programId: 'BSN', catalogReleaseId: 'fall-2026', counters, requirements,
})

/**
 * Reusable, named end-to-end data packs for rules debugging. Each pack is a
 * compact institution scenario, not a mock of the evaluator. Add a pack when
 * a policy issue is found so it cannot regress silently.
 */
export const DEGREE_AUDIT_FIXTURE_PACKS = Object.freeze([
  {
    id: 'major-complete',
    title: 'Completed major with institution and major GPA checks',
    input: {
      academicPlans: [corePlan({ requirements: [{ id: 'nursing-core', label: 'Nursing core', type: 'course_group', courseIds: ['NUR-301', 'NUR-302'], minimumCourses: 2 }] })],
      catalogCourses: [{ id: 'NUR-301', fulfills: ['major'] }, { id: 'NUR-302', fulfills: ['major'] }, { id: 'ENG-101', fulfills: ['gen_ed'] }],
      attempts: [
        { courseId: 'NUR-301', credits: 3, grade: 'A', status: 'completed' },
        { courseId: 'NUR-302', credits: 3, grade: 'B', status: 'completed' },
        { courseId: 'ENG-101', credits: 3, grade: 'B+', status: 'completed' },
      ],
      ruleTemplates: [
        createAuditRuleTemplate({ id: 'major-gpa', title: 'Major GPA', tier: 'academic_plan', scope: { kind: 'academic_plan', academicPlanId: 'bsn-major' }, rules: [{ type: 'metric_minimum', metricId: 'gpa', value: 3 }] }),
        createAuditRuleTemplate({ id: 'institution-gpa', title: 'Institution GPA', tier: 'institution', scope: { kind: 'institution' }, rules: [{ type: 'metric_minimum', metricId: 'gpa', value: 3 }] }),
      ],
    },
    verify(audit) {
      const major = audit.tiers.find((tier) => tier.tier === 'academic_plan').results[0]
      return audit.satisfied && major.metrics.gpa === 3.5
    },
  },
  {
    id: 'category-shortfall',
    title: 'Graduation category shortfall: one Liberal Arts course where two are required',
    input: {
      academicPlans: [corePlan({
        counters: [{ id: 'liberal_arts', label: 'Liberal Arts', scope: { fulfills: ['liberal_arts'] } }],
        requirements: [{ id: 'liberal-arts', label: 'Two Liberal Arts courses', type: 'rule', rule: { type: 'counter_minimum', counterId: 'liberal_arts', metric: 'courses', minimum: 2 } }],
      })],
      catalogCourses: [{ id: 'HIS-101', fulfills: ['liberal_arts'] }],
      attempts: [{ courseId: 'HIS-101', credits: 3, grade: 'A', status: 'completed' }],
      ruleTemplates: [],
    },
    verify(audit) {
      const plan = audit.degreeAudit.plans[0]
      return !audit.satisfied && plan.counters[0].courses === 1 && plan.requirements[0].remaining.courses === 1
    },
  },
  {
    id: 'grade-and-pass-formula',
    title: 'B-minus-or-better credits plus Pass outside major/elective',
    input: {
      academicPlans: [corePlan({ requirements: [{ id: 'major', label: 'Major course', type: 'course', courseIds: ['NUR-301'] }] })],
      catalogCourses: [
        { id: 'NUR-301', fulfills: ['major'], countsTowardGpa: true },
        { id: 'ELC-100', fulfills: ['elective'], countsTowardGpa: false },
        { id: 'GEN-100', fulfills: ['gen_ed'], countsTowardGpa: false },
      ],
      attempts: [
        { courseId: 'NUR-301', credits: 3, grade: 'B', status: 'completed' },
        { courseId: 'ELC-100', credits: 3, grade: 'B-', status: 'completed' },
        { courseId: 'GEN-100', credits: 3, grade: 'Pass', status: 'completed' },
      ],
      ruleTemplates: [createAuditRuleTemplate({
        id: 'quality-credit', title: 'Quality credit', tier: 'institution', scope: { kind: 'institution' },
        creditFormulas: [{ id: 'b_minus_or_pass_outside_major', minimumLetterGrade: 'B-', passFail: { includePass: true, excludeFulfills: ['major', 'elective'] } }],
        rules: [{ type: 'metric_minimum', metricId: 'credits_formula_b_minus_or_pass_outside_major', value: 9 }],
      })],
    },
    verify(audit) {
      const institution = audit.tiers.find((tier) => tier.tier === 'institution').results[0]
      return audit.satisfied && institution.metrics.credits_formula_b_minus_or_pass_outside_major === 9 && institution.metrics.gpa === 3
    },
  },
  {
    id: 'invalid-policy-metric',
    title: 'Invalid rule template: a missing metric routes the audit to review',
    input: {
      academicPlans: [corePlan({ requirements: [{ id: 'major', label: 'Major course', type: 'course', courseIds: ['NUR-301'] }] })],
      catalogCourses: [{ id: 'NUR-301', fulfills: ['major'] }],
      attempts: [{ courseId: 'NUR-301', credits: 3, grade: 'A', status: 'completed' }],
      ruleTemplates: [createAuditRuleTemplate({ id: 'bad-metric', title: 'Broken policy', tier: 'institution', scope: { kind: 'institution' }, rules: [{ type: 'metric_minimum', metricId: 'not_calculated', value: 1 }] })],
    },
    verify(audit) { return !audit.satisfied && audit.errors.some((error) => error.includes('metric was not found')) },
  },
])

export const runDegreeAuditFixturePack = (id) => {
  const fixture = DEGREE_AUDIT_FIXTURE_PACKS.find((item) => item.id === id)
  if (!fixture) return { fixture: null, audit: null, passed: false, errors: [`fixture was not found: ${id}`] }
  const audit = runTieredDegreeAudit(fixture.input)
  return { fixture: { id: fixture.id, title: fixture.title }, audit, passed: fixture.verify(audit), errors: [] }
}

export const runDegreeAuditFixturePacks = () => DEGREE_AUDIT_FIXTURE_PACKS.map((fixture) => runDegreeAuditFixturePack(fixture.id))
