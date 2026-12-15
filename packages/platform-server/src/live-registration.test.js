import test from 'node:test'
import assert from 'node:assert/strict'
import { createRegistrationReadHandlersFromPublished, parseRegistrationCalendar, REGISTRATION_PUBLISHED_ENTITIES } from '../../student-registration/src/index.js'
import { liveReadHandlers } from './live-handlers.js'
import { createHarness } from './test-harness.js'

const harness = (calendar) => {
  let h
  const live = liveReadHandlers({ getImports: () => h?.api.imports, entities: REGISTRATION_PUBLISHED_ENTITIES, build: calendar ? (source, options) => createRegistrationReadHandlersFromPublished(source, { ...options, calendar, now: () => new Date('2026-11-10T12:00:00Z') }) : createRegistrationReadHandlersFromPublished })
  h = createHarness({ apiOptions: { readHandlers: live } })
  return h
}

const load = async (h, entity, rows) => {
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
}

const loadAll = async (h) => {
  await load(h, 'terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load(h, 'programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await load(h, 'courses', [{ course_code: 'CS 101', title: 'Intro', credits: '3', subject: 'CS' }])
  await load(h, 'sections', [
    { term_code: 'F26', course_code: 'CS 101', section_code: '01', delivery_mode: 'In person', capacity: '2', instructor_id: 'T1', meeting_days: 'Tu/Th', start_time: '9:30 AM', end_time: '10:45 AM' },
    { term_code: 'F26', course_code: 'CS 101', section_code: '02', capacity: '1', meeting_days: 'MWF', start_time: '13:00', end_time: '13:50' },
  ])
  await load(h, 'students', [{ student_id: 'student-1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
  await load(h, 'enrollments', [
    { student_id: 'student-1', term_code: 'F26', course_code: 'CS 101', section_code: '01', status: 'enrolled' },
    { student_id: 'student-1', term_code: 'F26', course_code: 'CS 101', section_code: '02', status: 'waitlisted' },
  ])
}

test('before anything is published the registration reads show the demonstration data', async () => {
  const h = harness()
  const found = await h.call('student-1', 'GET', '/v1/registration/course-search', { query: { status: 'open' } })
  assert.equal(found.status, 200)
  assert.ok(found.body.data.total > 5)
  assert.ok(found.body.data.rows.every((row) => /^20\d\d-/.test(row.id)))
})

test('published sections and enrollments replace the demonstration data, and a student sees only their own schedule', async () => {
  const h = harness()
  await loadAll(h)
  const search = await h.call('student-1', 'GET', '/v1/registration/course-search', { query: { courseId: 'cs 101' } })
  assert.equal(search.body.data.total, 2)
  const [first, second] = search.body.data.rows
  assert.deepEqual([first.id, first.days, first.start, first.end, first.seatsOpen, first.status], ['F26-CS101-01', ['Tu', 'Th'], '09:30', '10:45', 1, 'open'])
  assert.deepEqual([second.days, second.start, second.seatsOpen, second.waitlisted, second.status], [['M', 'W', 'F'], '13:00', 1, 1, 'open'])
  assert.doesNotMatch(JSON.stringify(search.body.data), /"(instructorId|roomId|studentId)"/)

  const mine = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.equal(mine.status, 200)
  assert.equal(mine.body.data.found, true)
  assert.equal(mine.body.data.credits, 3)
  assert.deepEqual(mine.body.data.meetings.map((item) => item.id), ['F26-CS101-01'])
  assert.equal(mine.body.data.waitlist.length, 1)
  assert.equal(mine.body.data.canRegister, true)
})

test('a later publish shows up in the next read without a restart', async () => {
  const h = harness()
  await loadAll(h)
  await load(h, 'sections', [{ term_code: 'F26', course_code: 'CS 101', section_code: '03', capacity: '30', meeting_days: 'W', start_time: '18:00', end_time: '20:30' }])
  const search = await h.call('student-1', 'GET', '/v1/registration/course-search', { query: { courseId: 'CS101' } })
  assert.equal(search.body.data.total, 3)
})

test('published data survives a restart and the reads are the same', async () => {
  const h = harness()
  await loadAll(h)
  h.restart()
  const search = await h.call('student-1', 'GET', '/v1/registration/course-search', { query: { courseId: 'CS101' } })
  assert.equal(search.body.data.total, 2)
})

test('a published hold shows on the student’s schedule and stops them registering; releasing it takes effect on the next read', async () => {
  const h = harness()
  await loadAll(h)
  const before = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.deepEqual([before.body.data.holds, before.body.data.canRegister], [[], true], 'no holds published, none shown')
  await load(h, 'holds', [
    { student_id: 'student-1', hold_code: 'ADV', hold_type: 'Advising', label: 'Advising meeting required', owner: 'Academic Advising', placed_date: '2026-09-07', blocks_registration: 'yes', status: 'active' },
    { student_id: 'student-1', hold_code: 'LIB', hold_type: 'Library', label: 'Overdue book', blocks_registration: 'no', status: 'active' },
    { student_id: 'student-1', hold_code: 'OLD', hold_type: 'Financial', released_date: '2026-09-30', status: 'active' },
  ])
  const held = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.deepEqual(held.body.data.holds.map((hold) => hold.label), ['Advising meeting required', 'Overdue book'], 'the released hold is not shown')
  assert.equal(held.body.data.canRegister, false)
  await load(h, 'holds', [{ student_id: 'student-1', hold_code: 'ADV', hold_type: 'Advising', status: 'released' }])
  const released = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.deepEqual(released.body.data.holds.map((hold) => hold.label), ['Overdue book'])
  assert.equal(released.body.data.canRegister, true, 'a hold that does not block does not stop registration')
})

const CALENDAR = parseRegistrationCalendar(JSON.stringify({ terms: [{
  term: 'F26', timeZone: 'America/New_York', opens: '2026-11-02T08:00', closes: '2026-12-18T17:00', advising: '2026-10-20', paymentDue: '2026-12-01',
  options: [
    { id: 'A', name: 'Mornings', sections: ['F26-CS101-01'], rules: [{ id: 'credits', level: 'must', met: true, label: '12 to 18 credits' }, { id: 'friday', level: 'nice', met: true, label: 'Friday off' }] },
    { id: 'B', name: 'Not published', sections: ['F26-CS999-01'], rules: [] },
  ],
}] })).windows

test('the schedule read serves the college\'s registration dates and the options its published sections support, to the student only', async () => {
  const h = harness(CALENDAR)
  await loadAll(h)
  const mine = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.equal(mine.status, 200)
  const { registration } = mine.body.data
  assert.equal(registration.term, 'F26'); assert.equal(registration.timeZone, 'America/New_York')
  assert.deepEqual(registration.dates.map((date) => [date.id, date.day]), [['advising-check-in', '2026-10-20'], ['registration-opens', '2026-11-02'], ['payment-due', '2026-12-01'], ['registration-closes', '2026-12-18']])
  assert.deepEqual(registration.options.map((option) => [option.id, option.credits, option.courses[0].days, option.courses[0].start]), [['A', 3, ['Tu', 'Th'], '09:30']])
  assert.deepEqual(registration.withheldOptions, ['B'])
  assert.deepEqual(registration.options[0].rules.map((rule) => [rule.id, rule.level, rule.met]), [['credits', 'must', true], ['friday', 'nice', true]])
  assert.doesNotMatch(JSON.stringify(registration), /instructor|studentId/i)
  // A student with no classes still gets the dates, because that is when they most need them.
  const nobody = await h.call('student-2', 'GET', '/v1/registration/schedule')
  assert.equal(nobody.body.data.found, false)
  assert.equal(nobody.body.data.registration.dates.length, 4)
})

test('with no registration setting the read serves no dates and no options, and never the demonstration ones', async () => {
  const h = harness([])
  await loadAll(h)
  const mine = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.equal(mine.body.data.registration, null)
  assert.doesNotMatch(JSON.stringify(mine.body), /BIO 310|registration-opens/)
})

test('saving a pick is the existing schedule-plan request: it is proposed for review and registers nothing', async () => {
  const h = harness(CALENDAR)
  await loadAll(h)
  const before = await h.call('student-1', 'GET', '/v1/registration/schedule')
  const sent = await h.call('student-1', 'POST', '/v1/registration/schedule-plan', { body: { payload: { term: 'F26', optionId: 'A', sections: ['F26-CS101-01'], credits: 3 }, goal: 'Save my schedule plan' } })
  assert.equal(sent.status, 202, JSON.stringify(sent.body))
  const after = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.deepEqual(after.body.data.meetings, before.body.data.meetings, 'the registered classes are unchanged')
  assert.equal(after.body.data.credits, before.body.data.credits)
})
