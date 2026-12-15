import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderServerSchedule } from './schedule-view.js'
import { renderRegistrationRoute } from './views.js'
import { SCHEDULE_UNIT } from './registration-server-view.js'
import { SCHEDULE_SERVER_MESSAGES } from './schedule-server-copy.js'
import { finalForStudent } from './schedule-server-detail.js'

// Step 8.27.35: instructors, rooms, finals and the campus time zone on the connected Schedule, from the schedule read.
const meeting = (id, courseId, extra = {}) => ({ id, courseId, number: '01', days: ['M', 'W'], start: '09:00', end: '09:50', credits: 3, modality: 'In person', seatsOpen: 5, waitlisted: 0, ...extra })
const FULL = meeting('a', 'ENGCMP0203', { instructor: { name: 'Dr. Ana Ng' }, room: { building: 'Hall', number: '204' }, final: { date: '2026-12-15', start: '13:30', end: '15:30' } })
const BARE = meeting('b', 'SOC0436', { instructor: null, room: null, final: null, start: '15:00', end: '15:50' })
const DATA = { found: true, credits: 6, canRegister: true, waitlist: [], holds: [], campusTimeZone: { zone: 'America/Chicago', source: 'Registrar, published academic calendar' }, meetings: [FULL, BARE] }
const prefs = (language, timeZone) => ({ preferences: { language, locale: language, timeZone } })
const render = (data = DATA, language = 'en-US', timeZone = 'America/Chicago') => toHtml(renderServerSchedule(data, prefs(language, timeZone)))

test('each class shows its instructor, room and final, and says when the college has not published one', () => {
  const out = render()
  const full = out.slice(out.indexOf('data-meeting="a"'), out.indexOf('data-meeting="b"'))
  assert.match(full, /Instructor: Dr\. Ana Ng/); assert.match(full, /Room: Hall, room 204/); assert.match(full, /Final exam: Tuesday, December 15, 2026, 1:30 PM–3:30 PM/)
  const bare = out.slice(out.indexOf('data-meeting="b"'), out.indexOf('data-finals='))
  assert.match(bare, /data-instructor="none">Instructor: not published by the college/); assert.match(bare, /data-room="none">Room: not published by the college/); assert.match(bare, /data-final-line="none">Final exam: not published by the college/)
  assert.doesNotMatch(out, /\[object Object\]|undefined|null/)
})

test('a building without a room number, or a room number without a building, is shown as published', () => {
  const out = render({ ...DATA, meetings: [meeting('c', 'CS1', { room: { building: 'Hall', number: null } }), meeting('d', 'CS2', { room: { building: null, number: '12' } })] })
  assert.match(out, /Room: Hall</); assert.match(out, /Room: 12</)
})

test('the campus time zone is the recorded setting with its source; with none it says so and converts nothing', () => {
  assert.match(render(), /data-campus-zone="recorded">Class times are campus time \(America\/Chicago\)\. Time zone source: Registrar, published academic calendar\./)
  assert.match(render({ ...DATA, campusTimeZone: { zone: 'America/Chicago', source: null } }), /The college did not say where this setting comes from/)
  for (const campusTimeZone of [null, undefined, { zone: 'EST' }, { zone: 'Mars/Phobos' }]) {
    const out = render({ ...DATA, campusTimeZone }, 'en-US', 'Asia/Tokyo')
    assert.match(out, /data-campus-zone="unknown">The college has not recorded its campus time zone/)
    assert.match(out, /Shown as the college published them/)
    assert.match(out, /data-final-day="2026-12-15"/, 'the date is the college\'s, not converted')
    assert.match(out, /1:30 PM–3:30 PM/)
  }
  assert.doesNotMatch(render(), /America\/New_York/, 'the data.js constant is not used')
})

test('a final is on the calendar on its own date and time in the student\'s time zone', () => {
  const same = render()
  assert.match(same, /data-final-day="2026-12-15"/); assert.match(same, /Shown in campus time \(America\/Chicago\), which is your time zone/)
  const tokyo = render(DATA, 'en-US', 'Asia/Tokyo')
  assert.match(tokyo, /data-final-day="2026-12-16"/, '1:30 PM in Chicago is the next morning in Tokyo')
  assert.doesNotMatch(tokyo, /data-final-day="2026-12-15"/)
  assert.match(tokyo, /4:30 AM–6:30 AM GMT\+9/); assert.match(tokyo, /Wednesday, December 16, 2026/)
  assert.match(tokyo, /Shown in your time zone \(Asia\/Tokyo\)\. The college publishes these in campus time \(America\/Chicago\)/)
  const la = finalForStudent(prefs('en-US', 'America/Los_Angeles'), { date: '2026-12-15', start: '01:00', end: '' }, { zone: 'America/Chicago' })
  assert.deepEqual([la.day, la.start, la.end], ['2026-12-14', '23:00', ''], 'an early exam falls on the day before to the west')
  const out = render({ ...DATA, meetings: [FULL, { ...BARE, final: { date: '2026-12-15', start: '08:00', end: '' } }, meeting('e', 'CS9', { final: { date: '2026-12-12', start: '10:00', end: '11:00' } })] })
  assert.ok(out.indexOf('data-final-day="2026-12-12"') < out.indexOf('data-final-day="2026-12-15"'), 'in date order')
  assert.ok(out.indexOf('data-final="b"') < out.indexOf('data-final="a"'), 'in time order within a day')
})

test('with no published final the calendar says so and a malformed final is not shown', () => {
  const none = render({ ...DATA, meetings: [BARE] })
  assert.match(none, /data-finals="none"/); assert.match(none, /The college has not published a final exam for any of your classes/)
  const bad = render({ ...DATA, meetings: [meeting('f', 'CS1', { final: { date: 'next week', start: '9am' } }), meeting('g', 'CS2', { final: { date: '2026-12-15' } })] })
  assert.match(bad, /data-finals="none"/)
})

test('Spanish shows the same detail in Spanish, with dates and times in the student\'s locale', () => {
  const out = render(DATA, 'es-US', 'Asia/Tokyo')
  assert.match(out, /Profesor: Dr\. Ana Ng/); assert.match(out, /Aula: Hall, aula 204/); assert.match(out, /Profesor: la universidad no lo ha publicado/)
  assert.match(out, /Exámenes finales/); assert.match(out, /miércoles, 16 de diciembre de 2026/); assert.match(out, /Origen de la zona horaria: Registrar, published academic calendar/)
  assert.match(out, /Se muestran en su zona horaria \(Asia\/Tokyo\)/)
})

test('the catalogs have the same keys and the same placeholders in both languages', () => {
  const en = SCHEDULE_SERVER_MESSAGES['en-US'], es = SCHEDULE_SERVER_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  const holes = (text) => [...text.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort().join()
  for (const key of Object.keys(en)) assert.equal(holes(es[key]), holes(en[key]), key)
})

test('the connected Registration route says where the campus time zone comes from instead of assuming one', () => {
  const state = { role: 'student', remote: true, resources: { [SCHEDULE_UNIT]: { status: 'loaded', data: { data: DATA } } }, ...prefs('en-US', 'America/Chicago') }
  assert.match(toHtml(renderRegistrationRoute(state)), /Class times are campus time \(America\/Chicago\)\. Time zone source: Registrar/)
  const unset = { ...state, resources: { [SCHEDULE_UNIT]: { status: 'loaded', data: { data: { ...DATA, campusTimeZone: null } } } } }
  assert.match(toHtml(renderRegistrationRoute(unset)), /has not recorded its campus time zone/)
})

test('markup in a record is escaped', () => {
  const out = render({ ...DATA, meetings: [meeting('x', 'CS1', { instructor: { name: '<img src=x onerror=alert(1)>' }, room: { building: '<b>Hall</b>', number: '1' } })] })
  assert.doesNotMatch(out, /<img|<b>Hall/); assert.match(out, /&lt;img/)
})
