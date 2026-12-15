import test from 'node:test'
import assert from 'node:assert/strict'
import { createRegistrationReadHandlersFromPublished, parseRegistrationCalendar, REGISTRATION_PUBLISHED_ENTITIES } from '@highered/student-registration'
import { generateStudentOptions, studentRulesFromCalendar } from '@highered/schedule-optimizer'
import { liveReadHandlers } from './live-handlers.js'
import { createHarness } from './test-harness.js'
import { withGeneratedRegistrationOptions } from './registration-options.js'

const rules = (extra = []) => [{ id: 'credits', level: 'must', met: true, label: 'Between 6 and 9 credits this term', kind: 'credits', min: 6, max: 9 }, { id: 'friday', level: 'nice', met: true, label: 'Friday off', kind: 'days-off', days: ['F'] }, ...extra]
const setting = (ruleList, sections = ['F26-CS101-01']) => JSON.stringify({ terms: [{ term: 'F26', timeZone: 'America/New_York', opens: '2026-11-02T08:00', closes: '2026-12-18T17:00', options: [{ id: 'A', name: 'College option', sections, rules: ruleList }] }] })
const CREDITS = { CS101: 3, MATH120: 3, ENG101: 3, ART200: 4 }

const harness = (source) => {
  let h
  const calendar = parseRegistrationCalendar(source).windows
  const live = liveReadHandlers({ getImports: () => h?.api.imports, entities: REGISTRATION_PUBLISHED_ENTITIES, build: (imports, options) => createRegistrationReadHandlersFromPublished(imports, { ...options, calendar, now: () => new Date('2026-11-10T12:00:00Z') }) })
  const readHandlers = withGeneratedRegistrationOptions(live, { generate: generateStudentOptions, rulesFrom: studentRulesFromCalendar, calendarSource: source, creditsOf: (id) => CREDITS[id] ?? null })
  h = createHarness({ apiOptions: { readHandlers } })
  return h
}

const load = async (h, entity, rows) => {
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
}

const loadAll = async (h, { holds = [] } = {}) => {
  await load(h, 'terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load(h, 'programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await load(h, 'courses', [{ course_code: 'CS 101', title: 'Intro', credits: '3', subject: 'CS' }, { course_code: 'MATH 120', title: 'Calc', credits: '3', subject: 'MATH' }, { course_code: 'ENG 101', title: 'Writing', credits: '3', subject: 'ENG' }, { course_code: 'ART 200', title: 'Studio', credits: '4', subject: 'ART' }])
  await load(h, 'sections', [
    { term_code: 'F26', course_code: 'CS 101', section_code: '01', capacity: '30', meeting_days: 'Tu/Th', start_time: '9:30 AM', end_time: '10:45 AM' },
    { term_code: 'F26', course_code: 'MATH 120', section_code: '01', capacity: '30', meeting_days: 'Tu/Th', start_time: '10:00 AM', end_time: '11:15 AM' },
    { term_code: 'F26', course_code: 'MATH 120', section_code: '02', capacity: '30', meeting_days: 'MW', start_time: '13:00', end_time: '14:15' },
    { term_code: 'F26', course_code: 'ENG 101', section_code: '01', capacity: '30', meeting_days: 'MW', start_time: '9:00 AM', end_time: '10:15 AM' },
    { term_code: 'F26', course_code: 'ART 200', section_code: '01', capacity: '30', meeting_days: 'F', start_time: '10:00 AM', end_time: '12:30 PM' },
    { term_code: 'F26', course_code: 'ART 200', section_code: '02', capacity: '0', meeting_days: 'M', start_time: '18:00', end_time: '20:30' },
  ])
  await load(h, 'students', [{ student_id: 'student-1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }, { student_id: 'student-2', first_name: 'Bo', last_name: 'Li', email: 'bo@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
  await load(h, 'enrollments', [{ student_id: 'student-1', term_code: 'F26', course_code: 'CS 101', section_code: '01', status: 'enrolled' }])
  if (holds.length) await load(h, 'holds', holds)
}

test('the schedule read carries options generated for this student from published sections, with the college\'s own registration data untouched', async () => {
  const h = harness(setting(rules()))
  await loadAll(h)
  const mine = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.equal(mine.status, 200, JSON.stringify(mine.body))
  const { registration } = mine.body.data
  assert.deepEqual(registration.options.map((option) => option.id), ['A'], 'the college-recorded option is still served')
  const { generated } = registration
  assert.equal(generated.status, 'generated')
  assert.equal(generated.proposal, true)
  assert.equal(generated.solver.realServiceStep, '4.4.7', 'the missing real solver service is stated')
  assert.match(generated.solver.limit, /not built/)
  assert.ok(generated.options.length >= 1)
  for (const option of generated.options) {
    const ids = option.courses.map((course) => course.sectionId)
    assert.ok(!ids.includes('F26-MATH120-01'), 'a section that overlaps the student\'s registered class is not offered')
    assert.ok(!ids.includes('F26-ART200-02'), 'a section with no open seat is not offered')
    assert.ok(option.termCredits >= 6 && option.termCredits <= 9, 'the student\'s registered credits count against the college\'s limit')
    const byId = Object.fromEntries(option.rules.map((rule) => [rule.id, rule]))
    assert.equal(byId.credits.met, true); assert.equal(byId.credits.label, 'Between 6 and 9 credits this term')
    assert.equal(byId.friday.met, !option.courses.some((course) => course.days.includes('F')))
  }
  assert.doesNotMatch(JSON.stringify(generated), /instructor|studentId/i)
})

test('an option that would break a must-meet rule is never in the read', async () => {
  const h = harness(setting(rules([{ id: 'nofri', level: 'must', met: true, label: 'No Friday classes', kind: 'days-off', days: ['F'] }])))
  await loadAll(h)
  const { generated } = (await h.call('student-1', 'GET', '/v1/registration/schedule')).body.data.registration
  assert.equal(generated.status, 'generated')
  for (const option of generated.options) {
    assert.ok(option.courses.every((course) => !course.days.includes('F')))
    assert.ok(option.rules.filter((rule) => rule.level === 'must').every((rule) => rule.met === true))
  }
})

test('a student sees options built from their own registered classes: another student gets different ones', async () => {
  const h = harness(setting(rules()))
  await loadAll(h)
  const one = (await h.call('student-1', 'GET', '/v1/registration/schedule')).body.data.registration.generated
  const two = (await h.call('student-2', 'GET', '/v1/registration/schedule')).body.data
  assert.equal(two.found, false)
  assert.equal(two.registration.generated.status, 'generated', 'a student with no classes still gets options')
  assert.notDeepEqual(two.registration.generated.options.map((option) => option.courses.map((course) => course.sectionId)), one.options.map((option) => option.courses.map((course) => course.sectionId)))
})

test('with a blocking hold, or a college record the generator cannot check, nothing is generated, the reason is stated and the college options remain', async () => {
  const held = harness(setting(rules()))
  await loadAll(held, { holds: [{ student_id: 'student-1', hold_code: 'ADV', hold_type: 'Advising', label: 'Advising meeting required', blocks_registration: 'yes', status: 'active' }] })
  const blocked = (await held.call('student-1', 'GET', '/v1/registration/schedule')).body.data.registration
  assert.deepEqual([blocked.generated.status, blocked.generated.reason, blocked.generated.options], ['unavailable', 'hold', []])
  assert.deepEqual(blocked.options.map((option) => option.id), ['A'])

  const vague = harness(setting([{ id: 'credits', level: 'must', met: true, label: '12 to 18 credits' }]))
  await loadAll(vague)
  const registration = (await vague.call('student-1', 'GET', '/v1/registration/schedule')).body.data.registration
  assert.deepEqual([registration.generated.status, registration.generated.reason], ['unavailable', 'unverifiable_rule'], 'a rule with no recorded numbers is not checked, and no limit is made up')
  assert.deepEqual(registration.options.map((option) => option.id), ['A'], 'the college-recorded options still work')
})

test('with no registration setting the read has no registration and nothing is generated', async () => {
  const h = harness('')
  await loadAll(h)
  const mine = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.equal(mine.body.data.registration, null)
})

test('saving a generated pick is the existing schedule-plan request: it is proposed for review and registers nothing', async () => {
  const h = harness(setting(rules()))
  await loadAll(h)
  const before = await h.call('student-1', 'GET', '/v1/registration/schedule')
  const [pick] = before.body.data.registration.generated.options
  const sent = await h.call('student-1', 'POST', '/v1/registration/schedule-plan', { body: { payload: { term: 'F26', optionId: pick.id, sections: pick.courses.map((course) => course.sectionId), credits: pick.credits }, goal: 'Save my schedule plan' } })
  assert.equal(sent.status, 202, JSON.stringify(sent.body))
  const after = await h.call('student-1', 'GET', '/v1/registration/schedule')
  assert.deepEqual(after.body.data.meetings, before.body.data.meetings, 'the registered classes are unchanged')
  assert.equal(after.body.data.credits, before.body.data.credits)
  assert.deepEqual(after.body.data.waitlist, before.body.data.waitlist)
  const search = await h.call('student-1', 'GET', '/v1/registration/course-search', { query: { courseId: pick.courses[0].courseId } })
  assert.ok(search.body.data.rows.find((row) => row.id === pick.courses[0].sectionId).seatsOpen === 30, 'no seat was taken')
})
