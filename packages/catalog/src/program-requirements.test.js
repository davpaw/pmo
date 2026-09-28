import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildRequirementDrivenCourseOptions,
  createAcademicPlan,
  evaluateAcademicPlanProgress,
} from './program-requirements.js'

const bsnPlan = () => createAcademicPlan({
  id: 'bsn-major', title: 'BSN', type: 'major', programId: 'BSN', catalogReleaseId: 'fall-2026',
  requirements: [
    { id: 'anatomy', label: 'Anatomy', type: 'course', courseIds: ['BIO-220'] },
    { id: 'nursing-core', label: 'Nursing core', type: 'course_group', courseIds: ['NUR-301', 'NUR-302'], minimumCourses: 2 },
    { id: 'nursing-elective', label: 'Nursing electives', type: 'elective_group', courseIds: ['NUR-410', 'NUR-420'], minimumCourses: 1, minimumCredits: 3 },
  ],
})

test('academic requirements show course and credit quantities still needed', () => {
  const progress = evaluateAcademicPlanProgress({ academicPlan: bsnPlan(), attempts: [{ courseId: 'NUR-301', credits: 3, status: 'completed' }] })
  assert.deepEqual(progress.errors, [])
  assert.equal(progress.requirements.find((item) => item.requirementId === 'nursing-core').remainingCourses, 1)
  assert.equal(progress.requirements.find((item) => item.requirementId === 'nursing-elective').remainingCredits, 3)
})

test('next-term options reflect unsatisfied major requirements only', () => {
  const catalogRelease = {
    id: 'fall-2026', status: 'published', courses: [
      { id: 'BIO-220', code: 'BIO-220', title: 'Anatomy', credits: 4, sections: [] },
      { id: 'NUR-301', code: 'NUR-301', title: 'Foundations', credits: 3, sections: [] },
      { id: 'NUR-302', code: 'NUR-302', title: 'Assessment', credits: 3, sections: [] },
      { id: 'NUR-410', code: 'NUR-410', title: 'Population Health', credits: 3, sections: [] },
      { id: 'NUR-420', code: 'NUR-420', title: 'Leadership', credits: 3, sections: [] },
    ],
  }
  const result = buildRequirementDrivenCourseOptions({ catalogRelease, academicPlans: [bsnPlan()], attempts: [{ courseId: 'NUR-301', credits: 3, status: 'completed' }] })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.courseOptions.map((course) => course.id), ['BIO-220', 'NUR-302', 'NUR-410', 'NUR-420'])
  assert.ok(result.courseOptions.every((course) => course.requirementIds.length))
  assert.ok(result.courseOptions.every((course) => course.requirementIds.every((id) => id !== 'undefined')))
})

test('planning refuses a moving draft catalog release', () => {
  const result = buildRequirementDrivenCourseOptions({ catalogRelease: { status: 'draft', courses: [] }, academicPlans: [bsnPlan()] })
  assert.deepEqual(result.courseOptions, [])
  assert.deepEqual(result.errors, ['a published catalog release is required'])
})
