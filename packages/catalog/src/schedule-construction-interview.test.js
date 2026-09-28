import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { advanceScheduleConstructionNlp, createScheduleConstructionInterview, selectGuidedScheduleOption } from './schedule-construction-interview.js'

const plan = createAcademicPlan({
  id: 'ce-leadership', title: 'Continuing Education Leadership', type: 'certificate', programId: 'CE-LEAD', catalogReleaseId: 'fall-2027',
  requirements: [{ id: 'core', label: 'Leadership core', type: 'course', courseIds: ['LEAD-101'] }],
})
const catalog = {
  id: 'fall-2027', status: 'published', courses: [{ id: 'LEAD-101', title: 'Leadership Foundations', credits: 3, sections: [
    { id: 'LEAD-101-EVE', deliveryMode: 'hybrid', meetings: [{ days: ['Tue'], start: '6:00 PM', end: '8:30 PM' }], openSeats: 12 },
    { id: 'LEAD-101-WED', deliveryMode: 'hybrid', meetings: [{ days: ['Wed'], start: '6:00 PM', end: '8:30 PM' }], openSeats: 12 },
    { id: 'LEAD-101-SAT', deliveryMode: 'in_person', meetings: [{ days: ['Sat'], start: '9:00 AM', end: '12:00 PM' }], openSeats: 12 },
    { id: 'LEAD-101-CLOSED', deliveryMode: 'in_person', meetings: [{ days: ['Thu'], start: '6:00 PM', end: '8:30 PM' }], openSeats: 0 },
  ] }],
}
const student = { id: 'student-1', academicProfile: { programId: 'CE-LEAD' } }

test('auto mode presents three program-valid schedule alternatives', () => {
  const result = createScheduleConstructionInterview({ mode: 'auto', student, academicPlan: plan, catalogRelease: catalog, targetCredits: 3 })
  assert.deepEqual(result.errors, [])
  assert.equal(result.interview.autoPlans.length, 3)
  assert.equal(new Set(result.interview.autoPlans.map((item) => item.courses[0].sectionId)).size, 3)
})

test('guided mode advances requirement-by-requirement using only open suggested sections', () => {
  const started = createScheduleConstructionInterview({ mode: 'guided', student, academicPlan: plan, catalogRelease: catalog })
  assert.deepEqual(started.errors, [])
  assert.equal(started.interview.currentRequirement.requirementId, 'core')
  assert.deepEqual(started.interview.suggestions[0].sections.map((section) => section.id), ['LEAD-101-EVE', 'LEAD-101-WED', 'LEAD-101-SAT'])
  const selected = selectGuidedScheduleOption({ interview: started.interview, courseId: 'LEAD-101', sectionId: 'LEAD-101-EVE' })
  assert.deepEqual(selected.errors, [])
  assert.equal(selected.interview.state, 'complete')
})

test('NLP mode changes only understood preferences and asks when it needs a constraint', () => {
  const started = createScheduleConstructionInterview({ mode: 'nlp', student, academicPlan: plan, catalogRelease: catalog })
  const updated = advanceScheduleConstructionNlp({ interview: started.interview, message: 'No classes before 6 PM' })
  assert.deepEqual(updated.errors, [])
  assert.equal(updated.interview.constraints.earliestClassTime, '6:00 PM')
  const unclear = advanceScheduleConstructionNlp({ interview: updated.interview, message: 'Make it better' })
  assert.match(unclear.response.question, /day, time, format, or course load/)
})
