import assert from 'node:assert/strict'
import test from 'node:test'
import { getVisibleProjectTree, projectTree, sampleUsers } from './portal-data.js'

const staff = sampleUsers.find((user) => user.id === 'staff')
const learner = sampleUsers.find((user) => user.id === 'student-part-staff')
const studentSection = projectTree.find((section) => section.id === 'student')

test('the session scenario list has one Staff option whose only role is staff', () => {
  assert.deepEqual(staff.roles, ['staff'])
  assert.equal(sampleUsers.filter((user) => user.roles.length === 1 && user.roles[0] === 'staff').length, 1)
  assert.equal(sampleUsers.filter((user) => user.persona === 'Staff').length, 1)
})

test('a staff-only user sees no student modules and still sees institution work', () => {
  const sections = getVisibleProjectTree(staff)
  assert.equal(sections.some((section) => section.id === 'student'), false)
  assert.ok(sections.some((section) => section.id === 'institution' && section.items.length > 0))
})

test('the staff role is not listed on the student section or any student module', () => {
  assert.equal(studentSection.access.includes('staff'), false)
  for (const item of studentSection.items) assert.equal(item.access.includes('staff'), false, item.id)
})

test('the work-study learner still sees student modules through student-part', () => {
  const student = getVisibleProjectTree(learner).find((section) => section.id === 'student')
  assert.ok(student && student.items.length > 0)
})
