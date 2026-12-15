import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { defaultDataset } from '@highered/synthetic-data'
import { CAMPUS_TIME_ZONE_ENV, campusTimeZoneFromEnvironment, isTimeZoneName } from './campus-time-zone.js'
import { createRegistrationReadHandlers, createRegistrationService } from './service.js'
import { createRegistrationReadHandlersFromPublished } from './published.js'

// Step 8.27.35: the schedule read carries the instructor, room and final exam the college published, and the campus time zone setting.
const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const FILES = {
  sections: [
    { term_code: 'F26', course_code: 'CS 101', section_code: '01', capacity: '30', instructor_id: 'T1', instructor_name: ' Dr. Ana Ng ', room_building: 'Hall', room_number: '204', meeting_days: 'MWF', start_time: '09:00', end_time: '09:50', final_date: '2026-12-15', final_start_time: '1:30 pm', final_end_time: '3:30 PM' },
    { term_code: 'F26', course_code: 'CS 102', section_code: '01', capacity: '30', instructor_id: 'E00001', meeting_days: 'Tu', start_time: '10:00', end_time: '10:50', final_date: '2026-02-30', final_start_time: '09:00' },
    { term_code: 'F26', course_code: 'CS 103', section_code: '01', capacity: '30', room_number: '12', meeting_days: 'Th', start_time: '11:00', end_time: '11:50', final_date: '2026-12-16' },
  ],
  enrollments: ['CS 101', 'CS 102', 'CS 103'].map((course_code) => ({ student_id: 'S1', term_code: 'F26', course_code, section_code: '01', status: 'enrolled' })),
  courses: [{ course_code: 'CS 101', credits: '3' }],
}
const ENV = { [CAMPUS_TIME_ZONE_ENV.zone]: 'America/Chicago', [CAMPUS_TIME_ZONE_ENV.source]: 'Registrar, confirmed 2026-12-01' }
const read = (env) => createRegistrationReadHandlersFromPublished(source(FILES), { env })['highered.registration.schedule']({ subject: 'S1' })

test('a published section carries its instructor name, room and final, and nothing is invented where the file has none', () => {
  const [one, two, three] = read(ENV).meetings
  assert.deepEqual(one.instructor, { name: 'Dr. Ana Ng' })
  assert.deepEqual(one.room, { building: 'Hall', number: '204' })
  assert.deepEqual(one.final, { date: '2026-12-15', start: '13:30', end: '15:30' })
  // An instructor id alone names nobody, even when it matches an id in the demonstration staff table.
  assert.equal(two.instructor, null)
  assert.equal(two.room, null)
  assert.equal(two.final, null, 'an impossible date is not a final')
  assert.deepEqual(three.room, { building: null, number: '12' })
  assert.equal(three.final, null, 'a final with no start time is not published')
  assert.doesNotMatch(JSON.stringify(read(ENV)), /"(instructorId|roomId)"/)
})

test('the demonstration data names instructor and room from its own tables, with no final exam', () => {
  const dataset = defaultDataset()
  const service = createRegistrationService(dataset)
  const enrolled = dataset.tables.enrollments.find((item) => item.status === 'enrolled')
  const { meetings } = service.schedule(enrolled.studentId)
  assert.ok(meetings.every((item) => item.final === null))
  assert.ok(meetings.some((item) => item.instructor && typeof item.instructor.name === 'string'))
  assert.ok(meetings.some((item) => item.room && item.room.building && item.room.number))
  assert.ok(meetings.every((item) => !('instructorId' in item) && !('roomId' in item)))
})

test('the campus time zone is the recorded setting with its source, or null; it is never assumed', () => {
  assert.deepEqual(read(ENV).campusTimeZone, { zone: 'America/Chicago', source: 'Registrar, confirmed 2026-12-01' })
  assert.equal(read({}).campusTimeZone, null)
  assert.deepEqual(campusTimeZoneFromEnvironment({ [CAMPUS_TIME_ZONE_ENV.zone]: 'UTC' }), { zone: 'UTC', source: null })
  for (const bad of ['EST', '-05:00', 'Mars/Phobos', 'America/', '', ' ']) assert.equal(campusTimeZoneFromEnvironment({ [CAMPUS_TIME_ZONE_ENV.zone]: bad }), null, bad)
  assert.equal(isTimeZoneName('America/New_York'), true)
  const empty = createRegistrationReadHandlers(createRegistrationService(), { env: {} })['highered.registration.schedule']({ subject: 'nobody' })
  assert.equal(empty.found, false)
})

test('the environment keys match the setup orchestrator adapter', () => {
  const text = readFileSync(new URL('../../setup-orchestrator/src/campus-time-zone-adapter.js', import.meta.url), 'utf8')
  const block = /CAMPUS_TIME_ZONE_ENV = Object\.freeze\(\{([^}]*)\}\)/.exec(text)[1]
  const keys = Object.fromEntries([...block.matchAll(/(\w+):\s*'([A-Z_]+)'/g)].map((match) => [match[1], match[2]]))
  assert.deepEqual(keys, { ...CAMPUS_TIME_ZONE_ENV })
})
