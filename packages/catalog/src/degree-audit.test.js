import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { createDegreeAudit } from './degree-audit.js'
import { evaluateDegreeRule } from './degree-rules.js'

test('the declarative rules engine returns evidence and remaining work', () => {
  const rule = { type: 'all', rules: [
    { type: 'course_completed', courseId: 'BIO-220' },
    { type: 'credits', courseIds: ['NUR-301', 'NUR-302'], minimum: 6 },
    { type: 'grade_minimum', courseIds: ['BIO-220'], minimumGrade: 'C' },
  ] }
  const evaluation = evaluateDegreeRule(rule, { attempts: [
    { courseId: 'BIO-220', credits: 4, grade: 'B', status: 'completed' },
    { courseId: 'NUR-301', credits: 3, grade: 'B', status: 'completed' },
  ] })
  assert.equal(evaluation.satisfied, false)
  assert.equal(evaluation.evidence[1].remaining.credits, 3)
  assert.equal(evaluation.evidence[2].satisfied, true)
})

test('degree audit evaluates Catalog requirements against authoritative attempts', () => {
  const plan = createAcademicPlan({
    id: 'biology-minor', title: 'Biology minor', type: 'minor', programId: 'BIO', catalogReleaseId: 'fall-2026',
    requirements: [{ id: 'bio-core', label: 'Biology core', type: 'course_group', courseIds: ['BIO-101', 'BIO-220'], minimumCourses: 2 }],
  })
  const audit = createDegreeAudit({ academicPlans: [plan], attempts: [{ courseId: 'BIO-101', credits: 3, status: 'completed' }] })
  assert.equal(audit.complete, false)
  assert.equal(audit.plans[0].requirements[0].remaining.courses, 1)
  assert.match(audit.disclaimer, /Academic records/)
})

test('audit rules can count curriculum categories, levels, and GPA from catalog attributes', () => {
  const requirements = [
    { id: 'liberal-arts', label: 'Liberal Arts', type: 'rule', rule: { type: 'course_count', fulfills: ['liberal_arts'], minimum: 2 } },
    { id: 'upper-science', label: 'Upper science', type: 'rule', rule: { type: 'course_count', creditTypes: ['science'], classLevels: ['300'], minimum: 1 } },
    { id: 'overall-gpa', label: 'GPA', type: 'rule', rule: { type: 'gpa_minimum', minimum: 3 } },
  ]
  const plan = createAcademicPlan({ id: 'general', title: 'General studies', type: 'certificate', programId: 'GEN', catalogReleaseId: 'fall-2026', requirements })
  const catalogCourses = [
    { id: 'ART-101', fulfills: ['liberal_arts'], creditType: 'arts', classLevel: '100' },
    { id: 'HIS-120', fulfills: ['liberal_arts'], creditType: 'humanities', classLevel: '100' },
    { id: 'BIO-301', fulfills: ['science'], creditType: 'science', classLevel: '300' },
  ]
  const attempts = [
    { courseId: 'ART-101', credits: 3, grade: 'A', status: 'completed' },
    { courseId: 'HIS-120', credits: 3, grade: 'B', status: 'completed' },
    { courseId: 'BIO-301', credits: 4, grade: 'A', status: 'completed' },
  ]
  const audit = createDegreeAudit({ academicPlans: [plan], catalogCourses, attempts })
  assert.equal(audit.complete, true)
  assert.equal(audit.plans[0].requirements.find((item) => item.id === 'overall-gpa').gpa, 3.7)
})

test('plan-local counters summarize category quantities once and drive requirement rules', () => {
  const plan = createAcademicPlan({
    id: 'core', title: 'Core curriculum', type: 'certificate', programId: 'CORE', catalogReleaseId: 'fall-2026',
    counters: [
      { id: 'liberal_arts', label: 'Liberal Arts', scope: { fulfills: ['liberal_arts'] } },
      { id: 'science', label: 'Science', scope: { creditTypes: ['science'] } },
    ],
    requirements: [
      { id: 'liberal-arts-quantity', label: 'Two Liberal Arts classes', type: 'rule', rule: { type: 'counter_minimum', counterId: 'liberal_arts', metric: 'courses', minimum: 2 } },
      { id: 'science-quantity', label: 'Six Science credits', type: 'rule', rule: { type: 'counter_minimum', counterId: 'science', metric: 'credits', minimum: 6 } },
    ],
  })
  const audit = createDegreeAudit({
    academicPlans: [plan],
    catalogCourses: [
      { id: 'ART-101', fulfills: ['liberal_arts'] }, { id: 'HIS-120', fulfills: ['liberal_arts'] }, { id: 'BIO-101', creditType: 'science' },
    ],
    attempts: [
      { courseId: 'ART-101', credits: 3, status: 'completed' }, { courseId: 'HIS-120', credits: 3, status: 'completed' }, { courseId: 'BIO-101', credits: 4, status: 'completed' },
    ],
  })
  assert.equal(audit.plans[0].counters.find((counter) => counter.id === 'liberal_arts').courses, 2)
  assert.equal(audit.plans[0].requirements.find((requirement) => requirement.id === 'science-quantity').remaining.credits, 2)
})
