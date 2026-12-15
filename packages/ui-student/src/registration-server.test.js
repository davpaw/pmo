import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderRegistrationRoute } from './views.js'
import { SCHEDULE_UNIT } from './registration-server-view.js'
import { REGISTRATION_MESSAGES } from './registration-copy.js'

// Step 8.27.21: the connected Registration route draws only what the registration schedule read returns.
const meeting = (id, courseId, extra = {}) => ({ id, courseId, number: '01', days: ['M', 'W'], start: '08:00', end: '08:50', credits: 3, modality: 'In person', seatsOpen: 5, ...extra })
const state = (held, language = 'en-US') => ({ role: 'student', remote: true, resources: held ? { [SCHEDULE_UNIT]: held } : {}, preferences: { language, locale: language, timeZone: 'America/New_York' } })
const DATA = { found: true, credits: 6, canRegister: true, waitlist: [], holds: [], meetings: [meeting('a', 'ENGCMP0203'), meeting('b', 'SOC0436', { seatsOpen: 0, start: '15:00', end: '15:50' })] }
const html = (s) => toHtml(renderRegistrationRoute(s))

test('with the server data it shows registration state, credits and the classes, and no demonstration fixture', () => {
  const out = html(state({ status: 'loaded', data: { data: DATA } }))
  assert.match(out, /data-registration="server"/); assert.match(out, /data-registration-state="open"/)
  assert.match(out, /You can register for classes/); assert.match(out, /6 credits registered/)
  assert.match(out, /ENGCMP0203/); assert.match(out, /SOC0436/); assert.match(out, /8:00 AM–8:50 AM/); assert.match(out, /Full/); assert.match(out, /5 seats open/)
  assert.doesNotMatch(out, /BIO 310|Option A|Fall schedule options|data-registration="full"|\[object Object\]|undefined/)
})

test('a blocking hold says so and lists the hold', () => {
  const out = html(state({ status: 'loaded', data: { data: { ...DATA, canRegister: false, holds: [{ code: 'bursar', reason: 'Balance due', blocksRegistration: true }] } } }))
  assert.match(out, /data-registration-state="hold"/); assert.match(out, /You have 1 hold that blocks registration/); assert.match(out, /Balance due/)
})

test('loading, no record and unavailable each say so and show no data', () => {
  assert.match(html(state(null)), /data-registration-status="loading"/)
  assert.match(html(state({ status: 'loading' })), /Loading your registration/)
  assert.match(html(state({ status: 'loaded', data: { data: { found: false } } })), /data-registration-status="none"[^]*No registered classes are on file for you/)
  assert.match(html(state({ status: 'no-result' })), /data-registration-status="none"/)
  const out = html(state({ status: 'unavailable' }))
  assert.match(out, /data-registration-status="unavailable"/); assert.match(out, /not a sign that you are not registered|Esto no significa|It is not a sign/)
  assert.doesNotMatch(out, /ENGCMP0203/)
})

test('Spanish shows the same screen in Spanish, and both catalogs match', () => {
  const out = html(state({ status: 'loaded', data: { data: DATA } }, 'es-US'))
  assert.match(out, /Puede inscribirse en clases/); assert.match(out, /6 créditos inscritos/); assert.match(out, /Sección 01/); assert.match(out, /Completa/)
  assert.deepEqual(Object.keys(REGISTRATION_MESSAGES['es-US']).sort(), Object.keys(REGISTRATION_MESSAGES['en-US']).sort())
})

test('the demonstration (no resources) still draws the full screen', () => {
  const out = toHtml(renderRegistrationRoute({ role: 'student', preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' }, scheduleNow: '2026-12-10T15:00:00Z', proposals: [], acceptance: null, selectedOption: null, registrationUi: { pending: null } }))
  assert.match(out, /data-registration="full"/)
})
