import test from 'node:test'
import assert from 'node:assert/strict'
import { assignTeacherToSection, buildTeacherSchedule } from './teacher-assignments.js'

const dean = { id: 'dean-lee', roles: ['dean'] }
const teacher = { id: 'prof-rivera', availableSlotIds: ['mon-0900', 'wed-0900'], maxSections: 1 }
const firstSection = { id: 'NUR-301-01', termId: 'fall-2027', slotId: 'mon-0900', roomId: 'victoria-214', title: 'Foundations of Nursing' }

test('a dean assigns a teacher to an available section and produces a teacher-only schedule event', () => {
  const result = assignTeacherToSection({ section: firstSection, teacher, assignedBy: dean, assignedAt: '2027-06-01T12:00:00Z' })
  assert.deepEqual(result.errors, [])
  assert.equal(result.assignment.assignedBy.id, 'dean-lee')
  assert.equal(result.assignment.state, 'assigned')
  const schedule = buildTeacherSchedule({ teacherId: teacher.id, assignments: [result.assignment], sections: [firstSection] })
  assert.deepEqual(schedule.events.map((event) => event.title), ['Foundations of Nursing'])
  assert.ok(schedule.excludedFields.includes('student_roster'))
})

test('a teacher cannot self-assign and a dean cannot overbook a teacher', () => {
  const selfAssignment = assignTeacherToSection({ section: firstSection, teacher, assignedBy: { id: teacher.id, roles: ['educator'] } })
  assert.ok(selfAssignment.errors.some((error) => error.includes('authorized dean')))
  const existing = assignTeacherToSection({ section: firstSection, teacher, assignedBy: dean }).assignment
  const second = assignTeacherToSection({
    section: { id: 'NUR-302-01', termId: 'fall-2027', slotId: 'wed-0900', title: 'Nursing Assessment' }, teacher, assignedBy: dean, existingAssignments: [existing],
  })
  assert.ok(second.errors.some((error) => error.includes('maximum assigned section load')))
})
