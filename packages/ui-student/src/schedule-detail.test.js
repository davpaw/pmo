import { showCalendar } from './schedule-test-helpers.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { studentModule } from './index.js'
import { SCHEDULE_DETAIL_MESSAGES } from './schedule-detail-copy.js'
import { campusInstant, flagsOf, itemsOn, termOf, timeRange } from './schedule-model.js'
import { renderServerSchedule } from './schedule-view.js'

// Step 8.27.16: the Schedule screen names its term from the shown date, says where each item is, flags overlaps and shows times in the student's zone.
const clock = () => new Date('2026-12-10T15:00:00Z') // a Thursday, ten in the morning on campus
const host = (preferences = {}, route = 'schedule') => { const store = createHost({ modules: [studentModule], clock, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York', ...preferences } }); store.navigate(route); if (route === 'schedule') showCalendar(store); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('both languages have the same detail messages', () => {
  assert.deepEqual(Object.keys(SCHEDULE_DETAIL_MESSAGES['es-US']).sort(), Object.keys(SCHEDULE_DETAIL_MESSAGES['en-US']).sort())
})

test('the term comes from the date on screen, in the student language', () => {
  assert.deepEqual(termOf('2026-12-10'), { season: 'fall', year: '2026' })
  assert.equal(termOf('2027-02-01').season, 'spring'); assert.equal(termOf('2027-06-15').season, 'summer')
  assert.match(page(host()), /Fall 2026/)
  assert.match(page(host({ language: 'es-US', locale: 'es-US' })), /Otoño 2026/)
  const store = host(); store.stepSchedule('1'); for (let n = 0; n < 4; n++) store.stepSchedule('1')
  store.setScheduleView('week'); for (let n = 0; n < 30; n++) store.stepSchedule('1')
  assert.match(page(store), /ds-eyebrow">(Spring|Summer|Fall) 2027/)
  assert.doesNotMatch(page(store), /ds-eyebrow">Fall 2026/)
})

test('each item says its kind and its location in words, and a missing place says so', () => {
  const html = page(host())
  assert.match(html, /Location: Science 1/); assert.match(html, /Location: Virtual/); assert.match(html, /Class/); assert.match(html, /Appointment/)
  assert.match(page(host({ language: 'es-US', locale: 'es-US' })), /Lugar: Science 1/)
  assert.match(toHtml(renderServerSchedule({ found: true, meetings: [] }, host().getState())), /data-schedule/)
})

test('an overlap between two items is flagged on both, and the count is stated', () => {
  const html = page(host())
  assert.match(html, /data-flag="overlap"/)
  assert.match(html, /Overlaps with MATH 120/); assert.match(html, /Overlaps with Advising check-in/)
  assert.match(html, /data-overlap-count="1"/); assert.match(html, /1 overlap to sort out/)
  assert.match(page(host({ language: 'es-US', locale: 'es-US' })), /Se superpone con MATH 120/)
})

test('items in different places with under ten minutes between them are flagged back to back; same place is not', () => {
  const a = { id: 'a', start: '09:00', end: '09:50', place: 'Hale 1', title: 'A' }
  const b = { id: 'b', start: '09:55', end: '10:50', place: 'Gray 2', title: 'B' }
  const c = { id: 'c', start: '10:50', end: '11:30', place: 'Gray 2', title: 'C' }
  const d = { id: 'd', start: '10:20', end: '10:40', place: 'Hale 1', title: 'D' }
  const flags = flagsOf([a, b, c, d])
  assert.deepEqual(flags.get('b').tight.map((item) => item.id), ['a'])
  assert.deepEqual(flags.get('c').tight, [])
  assert.deepEqual(flags.get('d').overlaps.map((item) => item.id), ['b'])
  assert.deepEqual(flagsOf([{ id: 'x', start: '', end: '', place: '' }]).get('x'), { overlaps: [], tight: [] })
})

test('an empty day names the day and says there is nothing', () => {
  const store = host(); for (let n = 0; n < 2; n++) store.stepSchedule('1')
  assert.match(page(store), /data-empty[^>]*>Nothing is scheduled on Saturday, December 12\. You have no classes or appointments that day\./)
})

test('times are shown in the student zone; the zone is named and explained when it is not the campus zone', () => {
  assert.equal(new Date(campusInstant('2026-12-10', '09:30')).toISOString(), '2026-12-10T14:30:00.000Z')
  assert.equal(new Date(campusInstant('2026-07-10', '09:30')).toISOString(), '2026-07-10T13:30:00.000Z')
  const same = page(host())
  assert.match(same, /9:30 AM–10:45 AM/); assert.doesNotMatch(same, /data-zone-note/)
  const store = host({ timeZone: 'Asia/Tokyo' }); store.stepSchedule('-1')
  const tokyo = page(store)
  assert.match(tokyo, /data-zone-note/); assert.match(tokyo, /Asia\/Tokyo/); assert.match(tokyo, /11:30 PM–12:45 AM GMT\+9/)
  const state = store.getState()
  // A campus Friday class (10:30) is 12:30 AM Saturday in Tokyo, so it is on Saturday and not on Friday.
  assert.ok(itemsOn(state, '2026-12-12').some((item) => item.id === 'bio-210' && item.start === '00:30'))
  assert.ok(!itemsOn(state, '2026-12-11').some((item) => item.id === 'bio-210' && item.start === '00:30'))
  assert.equal(timeRange(state, { day: '2026-12-10', start: '09:30', end: '10:45' }), '9:30 AM–10:45 AM')
})

test('the server schedule flags meetings that overlap on a day and says the campus time zone only when the college recorded it', () => {
  const meeting = (id, courseId, start, end) => ({ id, courseId, days: ['M'], start, end, credits: 3, modality: 'In person' })
  const out = toHtml(renderServerSchedule({ found: true, credits: 6, canRegister: true, holds: [], waitlist: [], meetings: [meeting('a', 'BIO 1', '09:00', '10:00'), meeting('b', 'CHEM 2', '09:30', '10:30'), meeting('c', 'ART 3', '10:30', '11:00')] }, { preferences: { language: 'en-US', locale: 'en-US' } }))
  assert.match(out, /Overlaps with CHEM 2/); assert.match(out, /Overlaps with BIO 1/); assert.equal((out.match(/data-flag="overlap"/g) ?? []).length, 2)
  assert.match(out, /has not recorded its campus time zone/)
  assert.doesNotMatch(out, /America\/New_York/)
  const recorded = toHtml(renderServerSchedule({ found: true, credits: 6, canRegister: true, holds: [], waitlist: [], campusTimeZone: { zone: 'America/New_York', source: 'Registrar' }, meetings: [meeting('a', 'BIO 1', '09:00', '10:00')] }, { preferences: { language: 'en-US', locale: 'en-US' } }))
  assert.match(recorded, /Class times are campus time \(America\/New_York\)/)
})
