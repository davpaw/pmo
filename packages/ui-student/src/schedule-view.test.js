import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderServerSchedule, scheduleModel } from './schedule-view.js'
import { studentProfileDomain } from './profile.js'

// Step 7.10.57: the student's schedule is a week of meetings, from the figures the server returned.

const meeting = (id, courseId, days, start, end, extra = {}) => ({ enrollmentId: `EN-${id}`, credits: 3, id, courseId, number: '01', term: '2026-fall', days, start, end, modality: 'In person', status: 'open', seatsOpen: 32, waitlisted: 0, ...extra })
const DATA = { found: true, studentId: 'S1000001', credits: 15, canRegister: true, waitlist: [], holds: [],
  meetings: [meeting('a', 'ENGCMP0203', ['M', 'W', 'F'], '08:00', '08:50'), meeting('b', 'SOC0436', ['M', 'W', 'F'], '15:00', '15:50'), meeting('c', 'ENGLIT0541', ['M', 'W', 'F'], '12:00', '12:50'), meeting('d', 'MUSIC0711', ['Tu', 'Th'], '14:30', '15:45', { seatsOpen: 0, waitlisted: 4 })] }
const EN = { preferences: { language: 'en-US', locale: 'en-US' } }
const ES = { preferences: { language: 'es-US', locale: 'es-ES' } }
const render = (data = DATA, state = EN) => toHtml(renderServerSchedule(data, state))

test('each meeting appears under every day it meets, in time order, and the totals are the server\'s', () => {
  const model = scheduleModel(DATA)
  assert.deepEqual(model.byDay.map((day) => [day.token, day.meetings.map((item) => item.courseId)]), [['M', ['ENGCMP0203', 'ENGLIT0541', 'SOC0436']], ['Tu', ['MUSIC0711']], ['W', ['ENGCMP0203', 'ENGLIT0541', 'SOC0436']], ['Th', ['MUSIC0711']], ['F', ['ENGCMP0203', 'ENGLIT0541', 'SOC0436']]])
  const out = render()
  assert.match(out, /<dt>Credits<\/dt><dd>15<\/dd>/); assert.match(out, /<dt>Meetings<\/dt><dd>4<\/dd>/)
  assert.match(out, /Monday/); assert.match(out, /Thursday/)
  assert.ok(out.indexOf('ENGCMP0203') < out.indexOf('ENGLIT0541') && out.indexOf('ENGLIT0541') < out.indexOf('SOC0436'), 'ordered by start time within the day')
  assert.match(out, /8:00 AM–8:50 AM/)
})

test('seats, waitlist and registration state are shown from the server\'s fields; holds change the registration chip', () => {
  const out = render()
  assert.match(out, /32 seats open/); assert.match(out, /Full/); assert.match(out, /4 on the waitlist/)
  assert.match(out, /ds-pill ds-pill--ok">Open/)
  assert.match(render({ ...DATA, holds: [{ code: 'bursar', reason: 'Balance due' }] }), /ds-pill ds-pill--warn">On hold/)
  assert.match(render({ ...DATA, holds: [{ code: 'bursar', reason: 'Balance due' }] }), /Balance due/)
  assert.match(render({ ...DATA, canRegister: false }), /On hold/)
})

test('each meeting keeps its section id as secondary text, so an advisor and a student can name the same class', () => {
  assert.match(render(), /<code class="api-id">a<\/code>/)
  assert.match(render({ ...DATA, meetings: [meeting('F26-CS101-01', 'CS101', ['M'], '09:00', '09:50')] }), /<code class="api-id">F26-CS101-01<\/code>/)
})

test('the student identifier is not shown on this screen', () => {
  assert.doesNotMatch(render(), /S1000001|studentId|Student ID/i)
})

test('a meeting with no set days is listed apart, and a missing schedule says so', () => {
  const out = render({ ...DATA, meetings: [...DATA.meetings, meeting('e', 'ART0101', [], '', '', { modality: 'Online' })] })
  assert.match(out, /No set meeting time/); assert.match(out, /ART0101/)
  assert.match(render({ found: false }), /No schedule was found/)
})

test('it reads in Spanish with the person\'s clock and day names, and escapes every value', () => {
  const es = render(DATA, ES)
  assert.match(es, /Su semana/); assert.match(es, /lunes/); assert.match(es, /Créditos/); assert.match(es, /8:00/)
  const out = render({ ...DATA, meetings: [meeting('x', '<img src=x onerror=alert(1)>', ['M'], '09:00', '09:50', { modality: '<b>x</b>' })] })
  assert.doesNotMatch(out, /<img|<b>x/); assert.match(out, /&lt;img/)
})

test('the student domain renders the registration schedule read with this view and leaves other reads alone', () => {
  const out = toHtml(studentProfileDomain.render('highered.registration.schedule', { data: DATA }, EN))
  assert.match(out, /data-schedule/)
  assert.equal(studentProfileDomain.render('highered.support.case-status', { data: {} }, EN), undefined)
})
