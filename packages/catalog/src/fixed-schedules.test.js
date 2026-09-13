import test from 'node:test'
import assert from 'node:assert/strict'

import {
  assignFixedScheduleToStudent,
  buildFixedScheduleAdminView,
  createFixedScheduleTemplate,
  getAssignableFixedSchedules,
  publishFixedScheduleTemplate,
} from './fixed-schedules.js'

const nursingDraft = createFixedScheduleTemplate({
  title: 'BSN Cohort 12 · Fall 2026',
  programType: 'nursing',
  termId: '2026-fall',
  effectiveFrom: '2026-01-01',
  audience: { programIds: ['BSN'], cohortIds: ['cohort-12'] },
  courses: [
    { courseId: 'NUR-301', sectionId: 'NUR-301-12', credits: 3 },
    { courseId: 'BIO-220', sectionId: 'BIO-220-04', credits: 4 },
  ],
})

const nursingStudent = {
  id: 'student-1',
  academicProfile: { program: 'BSN', cohortIds: ['cohort-12'] },
}

test('an admin can author and publish a fixed nursing schedule', () => {
  const published = publishFixedScheduleTemplate(nursingDraft, { publishedBy: 'registrar-1', publishedAt: '2026-02-01T00:00:00Z' })
  assert.deepEqual(published.errors, [])
  assert.equal(published.template.status, 'published')
  assert.equal(published.template.courses.length, 2)
})

test('fixed schedules are offered only to the matching program cohort', () => {
  const template = publishFixedScheduleTemplate(nursingDraft).template
  assert.equal(getAssignableFixedSchedules({ templates: [template], student: nursingStudent, termId: '2026-fall', at: '2026-09-01' }).length, 1)
  assert.equal(getAssignableFixedSchedules({
    templates: [template],
    student: { id: 'student-2', academicProfile: { program: 'Psychology', cohortIds: ['cohort-12'] } },
    termId: '2026-fall',
    at: '2026-09-01',
  }).length, 0)
})

test('assignment preserves the fixed section snapshot and hands off to registration review', () => {
  const template = publishFixedScheduleTemplate(nursingDraft).template
  const result = assignFixedScheduleToStudent({ template, student: nursingStudent, assignedBy: 'registrar-1', assignedAt: '2026-09-01T10:00:00Z' })
  assert.deepEqual(result.errors, [])
  assert.equal(result.assignment.status, 'assigned_for_review')
  assert.equal(result.assignment.courseSections[0].sectionId, 'NUR-301-12')
  assert.equal(result.assignment.handoff.action, 'registration_validation')
  assert.ok(result.assignment.handoff.requiredChecks.includes('section capacity'))
})

test('continuing-education templates require a continuing-education learner', () => {
  const template = publishFixedScheduleTemplate(createFixedScheduleTemplate({
    title: 'Healthcare Administration Evening Cohort',
    programType: 'continuing_education',
    termId: '2026-fall',
    effectiveFrom: '2026-01-01',
    courses: [{ courseId: 'HCA-101', sectionId: 'HCA-101-EVE', credits: 3 }],
  })).template
  const accepted = assignFixedScheduleToStudent({
    template,
    student: { id: 'ce-1', studentType: 'continuing_education' },
    assignedAt: '2026-09-01T00:00:00Z',
  })
  const refused = assignFixedScheduleToStudent({
    template,
    student: nursingStudent,
    assignedAt: '2026-09-01T00:00:00Z',
  })
  assert.deepEqual(accepted.errors, [])
  assert.deepEqual(refused.errors, ['student is not eligible for this fixed schedule'])
})

test('the admin view is limited to authoring and eligibility-aware assignment', () => {
  const view = buildFixedScheduleAdminView({ templates: [nursingDraft], eligibleStudents: [nursingStudent] })
  assert.equal(view.title, 'Fixed schedules')
  assert.equal(view.eligibleStudentCount, 1)
  assert.deepEqual(view.excludedActions, ['reserve_seat', 'submit_registration', 'bill_student', 'collect_payment'])
})
