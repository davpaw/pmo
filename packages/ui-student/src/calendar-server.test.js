import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { CALENDAR_MESSAGES } from './calendar-copy.js'
import { wallInstant } from './calendar-ics.js'
import { buildServerCalendar, scheduleDataOf } from './calendar-server.js'
import { addServerCalendar } from './calendar-server-actions.js'
import { renderServerSchedule } from './schedule-view.js'
import { SCHEDULE_UNIT } from './registration-server-view.js'
import { finalForStudent } from './schedule-server-detail.js'

// Step 8.27.45: Add to my calendar on the connected Schedule, built from the schedule read and the support appointments.
const meeting = (id, courseId, extra = {}) => ({ id, courseId, number: '01', term: '2026-fall', days: ['M', 'W'], start: '09:00', end: '09:50', ...extra })
const FULL = meeting('a', 'ENGCMP0203', { instructor: { name: 'Dr. Ana; Ng, PhD' }, room: { building: 'Hall', number: '204' }, final: { date: '2026-12-15', start: '13:30', end: '15:30' } })
const BARE = meeting('b', 'SOC0436', { start: '15:00', end: '15:50', days: ['Tu'] })
const NODAYS = meeting('c', 'ART1', { days: [], start: '', end: '' })
const DATA = { found: true, campusTimeZone: { zone: 'America/Chicago', source: 'Registrar' }, meetings: [FULL, BARE, NODAYS] }
const APPTS = { appointments: [
  { id: 'sa-000001', type: 'advising', status: 'confirmed', slot: { startAt: '2026-12-18T15:00:00Z', endAt: '2026-12-18T15:30:00Z' } },
  { id: 'sa-000002', type: 'advising', status: 'requested', slot: { startAt: '2026-12-19T15:00:00Z' } },
  { id: 'sa-000003', type: 'advising', status: 'cancelled', slot: { startAt: '2026-12-20T15:00:00Z', endAt: '2026-12-20T15:30:00Z' } },
] }
const stateOf = (data = DATA, language = 'en-US', timeZone = 'Asia/Tokyo') => ({ preferences: { language, locale: language, timeZone }, scheduleNow: '2026-12-10T15:00:00Z', viewState: {},
  resources: { [SCHEDULE_UNIT]: { status: 'loaded', data: { data } }, 'support-appointments': { status: 'loaded', data: { data: APPTS } } } })
const unfold = (text) => text.replace(/\r\n /g, '')
const events = (text) => { const out = []; let cur = null; for (const line of unfold(text).split('\r\n')) { if (line === 'BEGIN:VEVENT') cur = []; else if (line === 'END:VEVENT') { out.push(cur); cur = null } else if (cur) cur.push(line) } return out }
const prop = (event, name) => event.find((line) => line.startsWith(name + ':') || line.startsWith(name + ';'))

test('classes are weekly events, finals and published instructor and room are included, appointments are exact instants', () => {
  const file = buildServerCalendar(stateOf(), Date.parse('2026-12-10T15:00:00Z')), list = events(file.content)
  assert.equal(file.count, 5); assert.equal(file.filename, 'schedule-fall-2026.ics')
  const a = list.find((e) => prop(e, 'UID').startsWith('UID:a-fall-2026'))
  assert.equal(prop(a, 'DTSTART'), 'DTSTART;TZID=America/Chicago:20260803T090000'); assert.equal(prop(a, 'DTEND'), 'DTEND;TZID=America/Chicago:20260803T095000')
  assert.match(prop(a, 'RRULE'), /^RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270101T055900Z$/)
  assert.equal(prop(a, 'SUMMARY'), 'SUMMARY:ENGCMP0203\\, section 01'); assert.equal(prop(a, 'LOCATION'), 'LOCATION:Hall\\, room 204')
  assert.equal(prop(a, 'DESCRIPTION'), 'DESCRIPTION:Instructor: Dr. Ana\\; Ng\\, PhD', 'text is escaped per RFC 5545')
  const final = list.find((e) => prop(e, 'UID').includes('-final-2026-12-15'))
  assert.equal(prop(final, 'DTSTART'), 'DTSTART;TZID=America/Chicago:20261215T133000'); assert.equal(prop(final, 'SUMMARY'), 'SUMMARY:Final exam: ENGCMP0203\\, section 01')
  const appts = list.filter((e) => prop(e, 'UID').startsWith('UID:support-'))
  assert.equal(appts.length, 2, 'only requested and confirmed appointments')
  assert.equal(prop(appts[0], 'DTSTART'), 'DTSTART:20261218T150000Z'); assert.equal(prop(appts[0], 'STATUS'), 'STATUS:CONFIRMED'); assert.equal(prop(appts[1], 'STATUS'), 'STATUS:TENTATIVE')
  assert.ok(file.content.includes('TZID:America/Chicago') && file.content.includes('BEGIN:VTIMEZONE'))
  for (const line of file.content.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, 'lines are folded')
})

test('the final is the same instant the Schedule shows a student in another time zone', () => {
  const state = stateOf(), final = events(buildServerCalendar(state).content).find((e) => prop(e, 'UID').includes('-final-'))
  const [, day, clock] = /TZID=America\/Chicago:(\d{8})T(\d{4})/.exec(prop(final, 'DTSTART'))
  const instant = wallInstant(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`, `${clock.slice(0, 2)}:${clock.slice(2)}`, 'America/Chicago')
  const shown = finalForStudent(state, { date: '2026-12-15', start: '13:30', end: '15:30' }, { zone: 'America/Chicago' })
  assert.equal(instant, shown.startAt); assert.equal(instant, Date.parse('2026-12-15T19:30:00Z'))
  assert.ok(unfold(buildServerCalendar(state).content).includes('TZOFFSETTO:-0600'))
})

test('with no recorded campus time zone nothing is converted: floating times, no VTIMEZONE, and the screen says so', () => {
  const state = stateOf({ ...DATA, campusTimeZone: null }), file = buildServerCalendar(state)
  assert.ok(!file.content.includes('TZID') && !file.content.includes('VTIMEZONE'))
  const a = events(file.content).find((e) => prop(e, 'UID').startsWith('UID:a-'))
  assert.equal(prop(a, 'DTSTART'), 'DTSTART:20260803T090000'); assert.match(prop(a, 'RRULE'), /UNTIL=20261231T235900$/)
  assert.equal(prop(events(file.content).find((e) => prop(e, 'UID').includes('-final-')), 'DTSTART'), 'DTSTART:20261215T133000')
  const out = toHtml(renderServerSchedule(state.resources[SCHEDULE_UNIT].data.data, state))
  assert.match(out, /data-calendar-zone="unknown"/); assert.match(out, /no class or final time is converted/)
})

test('creating the file makes no request, and records the outcome in the view state', () => {
  const requests = [], realFetch = globalThis.fetch
  globalThis.fetch = (...args) => { requests.push(args); return Promise.reject(Error('no requests')) }
  try {
    const state = stateOf(), store = { getState: () => state, setViewState: (patch) => Object.assign(state.viewState, patch) }
    let handed
    assert.equal(addServerCalendar(store, { download: (file) => { handed = file; return { ok: true } } }).ok, true)
    assert.equal(state.viewState.scheduleCalendarUi.status, 'done'); assert.equal(handed.count, 5)
    assert.equal(addServerCalendar(store, { download: () => ({ ok: false, code: 'DOWNLOAD_FAILED' }) }).ok, false); assert.equal(state.viewState.scheduleCalendarUi.status, 'failed')
    assert.equal(requests.length, 0)
  } finally { globalThis.fetch = realFetch }
})

test('nothing to add: no button and an honest message; a read that is not loaded gives no file', () => {
  const state = stateOf({ found: true, meetings: [NODAYS] }); state.resources['support-appointments'] = { status: 'loaded', data: { data: { appointments: [] } } }
  const out = toHtml(renderServerSchedule(state.resources[SCHEDULE_UNIT].data.data, state))
  assert.match(out, /no classes with a meeting time/); assert.doesNotMatch(out, /data-action="schedule-calendar-server"/)
  assert.equal(scheduleDataOf({ resources: { [SCHEDULE_UNIT]: { status: 'loading' } } }), null)
})

test('the button and note are drawn in English and Spanish with key parity', () => {
  const en = toHtml(renderServerSchedule(DATA, stateOf())), es = toHtml(renderServerSchedule(DATA, stateOf(DATA, 'es-US')))
  assert.match(en, /data-action="schedule-calendar-server"[^>]*>Add to my calendar</); assert.match(es, /data-action="schedule-calendar-server"[^>]*>Agregar a mi calendario</)
  assert.match(es, /hora del campus \(America\/Chicago\)/)
  assert.deepEqual(Object.keys(CALENDAR_MESSAGES['en-US']).sort(), Object.keys(CALENDAR_MESSAGES['es-US']).sort())
  assert.doesNotMatch(en + es, /\[object Object\]|undefined/)
})
