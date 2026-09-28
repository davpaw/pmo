import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSectionCalendar, querySectionOccurrencesInArea } from './section-calendar.js'

const occurrence = {
  id: 'lead-101-1', sectionId: 'LEAD-101-EVE', title: 'Leadership Foundations', startAt: '2027-09-14T22:00:00Z', endAt: '2027-09-15T00:30:00Z', timeZone: 'America/New_York', deliveryMode: 'hybrid',
  location: { campusId: 'main', buildingId: 'hall-a', roomId: '201', floorId: '2', zoneId: 'room-201', spatialBounds: { minX: 10, minY: 10, maxX: 20, maxY: 20 } }, capacity: 24, enrolledCount: 18,
}

test('student, teacher, and dean calendars expose only the sections appropriate to their relationship', () => {
  const input = { day: '2027-09-14', occurrences: [occurrence], enrollments: [{ studentId: 'student-1', sectionId: 'LEAD-101-EVE', status: 'enrolled' }], teachingAssignments: [{ teacherId: 'teacher-1', sectionId: 'LEAD-101-EVE', state: 'assigned' }] }
  assert.equal(buildSectionCalendar({ ...input, viewer: { id: 'student-1', roles: ['student'] } }).events.length, 1)
  assert.equal(buildSectionCalendar({ ...input, viewer: { id: 'teacher-1', roles: ['teacher'] } }).events[0].location.roomId, '201')
  assert.equal(buildSectionCalendar({ ...input, viewer: { id: 'dean-1', roles: ['dean'] } }).events.length, 1)
  assert.equal(buildSectionCalendar({ ...input, viewer: { id: 'admin-1', roles: ['administrator'] } }).events.length, 1)
  assert.equal(buildSectionCalendar({ ...input, viewer: { id: 'other', roles: ['student'] } }).events.length, 0)
})

test('rubber-band area queries are safety-authorized and omit student identity', () => {
  const bounds = { minX: 15, minY: 15, maxX: 25, maxY: 25 }
  const denied = querySectionOccurrencesInArea({ viewer: { id: 'dean-1', roles: ['dean'] }, day: '2027-09-14', bounds, occurrences: [occurrence] })
  assert.match(denied.errors[0], /authorization/)
  const allowed = querySectionOccurrencesInArea({ viewer: { id: 'safety-1', roles: ['safety'] }, day: '2027-09-14', bounds, occurrences: [occurrence] })
  assert.deepEqual(allowed.errors, [])
  assert.equal(allowed.classes[0].enrolledCount, 18)
  assert.ok(allowed.classes[0].excludedFields.includes('student_roster'))
  assert.deepEqual(querySectionOccurrencesInArea({ viewer: { id: 'admin-1', roles: ['administrator'] }, day: '2027-09-14', bounds, occurrences: [occurrence] }).errors, [])
})
