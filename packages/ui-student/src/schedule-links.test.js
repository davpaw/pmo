import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderServerSchedule } from './schedule-view.js'
import { mapBindings } from './map-view.js'

// Step 8.27.57: a meeting shows time, class and location; the class opens its detail, the instructor drafts a message, the location opens the map.
const FULL = { id: 'a', courseId: 'ENGCMP0203', number: '01', days: ['M'], start: '09:00', end: '09:50', credits: 3, modality: 'In person', seatsOpen: 5, instructor: { name: 'Dr. Ana Ng' }, room: { building: 'Hall', number: '204' }, final: { date: '2026-12-15', start: '13:30', end: '15:30' } }
const DATA = { found: true, credits: 3, canRegister: true, waitlist: [], holds: [], meetings: [FULL] }
const render = (language = 'en-US') => toHtml(renderServerSchedule(DATA, { preferences: { language, locale: language, timeZone: 'America/Chicago' } }))
const row = (out) => out.slice(out.indexOf('data-meeting="a"'), out.indexOf('</li>', out.indexOf('data-meeting="a"')))

test('the meeting row holds time, class and location; the rest is inside the class detail', () => {
  const out = row(render())
  assert.match(out, /<details data-class-detail><summary>ENGCMP0203 · Section 01<\/summary>/)
  const outside = out.replace(/<details[\s\S]*<\/details>/, '')
  assert.match(outside, /9:00 AM/); assert.match(outside, /data-action="schedule-map"[^>]*data-building="Hall"/)
  assert.doesNotMatch(outside, /credits|seats|Dr\. Ana Ng|Final exam/)
  const inside = out.match(/<details[\s\S]*<\/details>/)[0]
  for (const part of [/3 credits/, /5 seats/, /Dr\. Ana Ng/, /Hall, room 204/, /Final exam/]) assert.match(inside, part)
})

test('the instructor drafts a message in the Ask box and the location opens the map, in both languages', () => {
  const en = render()
  assert.match(en, /data-action="ask-fill"[^>]*data-text="Message Dr\. Ana Ng about ENGCMP0203"/)
  assert.match(en, /aria-label="Show Hall on the campus map"/)
  const es = render('es-US')
  assert.match(es, /data-text="Enviar un mensaje a Dr\. Ana Ng sobre ENGCMP0203"/)
  assert.match(es, /aria-label="Mostrar Hall en el mapa del campus"/)
})

test('a class with no published room shows that, with no map link', () => {
  const out = toHtml(renderServerSchedule({ ...DATA, meetings: [{ ...FULL, room: null, instructor: null }] }, { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/Chicago' } }))
  assert.match(out, /data-place="none">Location not published/); assert.doesNotMatch(out, /schedule-map|ask-fill/)
})

test('the location binding picks the building and opens the map', () => {
  for (const remote of [true, false]) {
    const calls = []
    const store = { getState: () => ({ remote }), setViewState: (v) => calls.push(['view', v]), setMapBuilding: (b) => calls.push(['local', b]), navigate: (r) => calls.push(['go', r]) }
    mapBindings.click['schedule-map'](store, { dataset: { building: 'Hall' } })
    assert.deepEqual(calls, [remote ? ['view', { mapBuilding: 'Hall' }] : ['local', 'Hall'], ['go', 'map']])
  }
})
