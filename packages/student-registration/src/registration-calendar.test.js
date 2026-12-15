import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { REGISTRATION_CALENDAR_ENV, parseRegistrationCalendar, registrationFor } from './registration-calendar.js'
import { createRegistrationReadHandlersFromPublished } from './published.js'

const setting = (extra = {}) => JSON.stringify({ terms: [{
  term: 'F26', timeZone: 'America/New_York', opens: '2026-11-02T08:00', closes: '2026-12-18T17:00', advising: '2026-10-20', paymentDue: '2026-12-01',
  options: [{ id: 'A', name: 'Mornings', sections: ['F26-CS101-01', 'F26-MA110-01'], rules: [{ id: 'credits', level: 'must', met: true, label: '12 to 18 credits' }, { id: 'friday', level: 'nice', met: false, label: 'Friday off' }, { id: 'evening', level: 'note', met: true, label: 'No evening class' }] }],
  ...extra,
}] })

const sections = { 'F26-CS101-01': { id: 'F26-CS101-01', courseId: 'CS101', number: '01', days: ['Tu', 'Th'], start: '09:30', end: '10:45', modality: 'In person' }, 'F26-MA110-01': { id: 'F26-MA110-01', courseId: 'MA110', number: '01', days: ['M', 'W'], start: '13:00', end: '13:50', modality: 'In person' } }
const sectionOf = (id) => sections[id] ?? null
const creditsOf = (code) => ({ CS101: 3, MA110: 4 })[code] ?? null

test('the setting names the environment key that setup records', () => {
  assert.equal(REGISTRATION_CALENDAR_ENV, 'REGISTRATION_CALENDAR_JSON')
  const setup = readFileSync(new URL('../../setup-orchestrator/src/registration-calendar-adapter.js', import.meta.url), 'utf8')
  assert.match(setup, new RegExp(`'${REGISTRATION_CALENDAR_ENV}'`))
})

test('a valid setting gives one window per term with its dates and options', () => {
  const parsed = parseRegistrationCalendar(setting())
  assert.equal(parsed.ok, true)
  assert.equal(parsed.windows.length, 1)
  assert.deepEqual(parsed.windows[0].dates.map((date) => date.id), ['registration-opens', 'registration-closes', 'advising-check-in', 'payment-due'])
  assert.deepEqual(parsed.windows[0].dates[0], { id: 'registration-opens', kind: 'registration', day: '2026-11-02', time: '08:00' })
  assert.equal(parsed.windows[0].dates[2].time, null)
})

test('nothing is guessed: an unset, malformed or incomplete setting serves nothing', () => {
  assert.deepEqual(parseRegistrationCalendar(undefined).errors, ['not_set'])
  assert.deepEqual(parseRegistrationCalendar('{').errors, ['not_json'])
  assert.deepEqual(parseRegistrationCalendar('{"terms":[]}').errors, ['no_terms'])
  for (const bad of [{ timeZone: 'Mars/Base' }, { opens: '2026-02-31' }, { opens: '11/02/2026' }, { closes: '2026-12-18T25:00' }, { options: [{ id: 'A', name: 'x', sections: [] }] }, { options: [{ id: 'A', name: 'x', sections: ['s'], rules: [{ id: 'r', level: 'maybe', met: true, label: 'x' }] }] }, { options: [{ id: 'A', name: 'x', sections: ['s'], rules: [{ id: 'r', level: 'must', met: 'yes', label: 'x' }] }] }, { options: [{ id: 'A', name: 'x', sections: ['s'], rules: [{ id: 'r', level: 'must', met: true }] }] }]) {
    const parsed = parseRegistrationCalendar(setting(bad))
    assert.equal(parsed.ok, false, JSON.stringify(bad))
    assert.deepEqual(parsed.windows, [])
  }
  assert.equal(parseRegistrationCalendar(JSON.stringify({ terms: [{ term: 'F26', timeZone: 'America/New_York' }] })).ok, false)
  assert.equal(parseRegistrationCalendar(JSON.stringify({ terms: [{ term: 'F26', timeZone: 'UTC', opens: '2026-11-02' }, { term: 'F26', timeZone: 'UTC', opens: '2027-03-02' }] })).ok, false)
})

test('options take credits and meetings from published sections, and an option naming an unpublished section is withheld', () => {
  const { windows } = parseRegistrationCalendar(setting({ options: [
    { id: 'A', name: 'Mornings', sections: ['F26-CS101-01', 'F26-MA110-01'], rules: [{ id: 'credits', level: 'must', met: true, label: '12 to 18 credits' }] },
    { id: 'B', name: 'Ghost', sections: ['F26-CS101-01', 'F26-NOPE-01'], rules: [] },
  ] }))
  const served = registrationFor(windows, { now: new Date('2026-11-10T12:00:00Z'), sectionOf, creditsOf })
  assert.equal(served.term, 'F26'); assert.equal(served.timeZone, 'America/New_York'); assert.equal(served.today, '2026-11-10')
  assert.deepEqual(served.options.map((option) => [option.id, option.credits]), [['A', 7]])
  assert.deepEqual(served.withheldOptions, ['B'])
  assert.deepEqual(served.options[0].courses[0], { sectionId: 'F26-CS101-01', courseId: 'CS101', number: '01', days: ['Tu', 'Th'], start: '09:30', end: '10:45', modality: 'In person' })
  const unknownCredits = registrationFor(windows, { now: new Date('2026-11-10T12:00:00Z'), sectionOf, creditsOf: () => null })
  assert.equal(unknownCredits.options[0].credits, null)
})

test('dates are in date order in the college time zone, and today is the college day', () => {
  const { windows } = parseRegistrationCalendar(setting())
  const served = registrationFor(windows, { now: new Date('2026-11-03T03:30:00Z'), sectionOf, creditsOf })
  assert.deepEqual(served.dates.map((date) => date.day), ['2026-10-20', '2026-11-02', '2026-12-01', '2026-12-18'])
  assert.equal(served.today, '2026-11-02') // 22:30 the evening before in New York
})

test('the window served is the earliest term not yet over, else the latest', () => {
  const two = JSON.stringify({ terms: [{ term: 'S27', timeZone: 'UTC', opens: '2027-03-01', closes: '2027-04-01' }, { term: 'F26', timeZone: 'UTC', opens: '2026-11-01', closes: '2026-12-01' }] })
  const { windows } = parseRegistrationCalendar(two)
  assert.equal(registrationFor(windows, { now: new Date('2026-11-15T00:00:00Z') }).term, 'F26')
  assert.equal(registrationFor(windows, { now: new Date('2026-12-15T00:00:00Z') }).term, 'S27')
  assert.equal(registrationFor(windows, { now: new Date('2028-01-01T00:00:00Z') }).term, 'S27')
  assert.equal(registrationFor([], {}), null)
})

test('the schedule read carries the registration window, for a student with and without classes, and null with no setting', () => {
  const calendar = parseRegistrationCalendar(setting()).windows
  const demo = createRegistrationReadHandlersFromPublished(null, { calendar, now: () => new Date('2026-11-10T12:00:00Z') })
  const read = demo['highered.registration.schedule']
  const none = read({ subject: 'nobody-at-all' })
  assert.equal(none.found, false)
  assert.equal(none.registration.term, 'F26')
  assert.deepEqual(none.registration.options, [])
  assert.deepEqual(none.registration.withheldOptions, ['A'])
  assert.doesNotMatch(JSON.stringify(none), /BIO 310|Option A/)
  const unset = createRegistrationReadHandlersFromPublished(null, { calendar: [] })['highered.registration.schedule']({ subject: 'nobody-at-all' })
  assert.equal(unset.registration, null)
})
