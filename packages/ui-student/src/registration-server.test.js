import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderRegistrationRoute } from './views.js'
import { SCHEDULE_UNIT } from './registration-server-view.js'
import { REGISTRATION_MESSAGES } from './registration-copy.js'
import { SCHEDULE_MESSAGES } from './schedule-copy.js'
import { registrationBindings } from './registration-actions.js'
import { ACTION_PATHS } from './connected-actions.js'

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

// Step 8.27.34: the college's registration dates and schedule options, from the `registration` field of the same read.
const REGISTRATION = {
  term: 'F26', timeZone: 'America/New_York', today: '2026-11-10', withheldOptions: [],
  dates: [
    { id: 'advising-check-in', kind: 'appointment', day: '2026-10-20', time: null },
    { id: 'registration-opens', kind: 'registration', day: '2026-11-02', time: '08:00' },
    { id: 'payment-due', kind: 'deadline', day: '2026-12-01', time: null },
    { id: 'registration-closes', kind: 'registration', day: '2026-12-18', time: '17:00' },
  ],
  options: [
    { id: 'A', name: 'Mornings', credits: 7, courses: [{ sectionId: 'F26-CS101-01', courseId: 'CS101', number: '01', days: ['Tu', 'Th'], start: '09:30', end: '10:45', modality: 'In person' }, { sectionId: 'F26-MA110-01', courseId: 'MA110', number: '01', days: ['M', 'W'], start: '13:00', end: '13:50', modality: 'In person' }], rules: [{ id: 'credits', level: 'must', met: true, label: '12 to 18 credits' }, { id: 'friday', level: 'nice', met: false, label: 'Friday off' }, { id: 'evening', level: 'note', met: true, label: 'No evening class' }] },
    { id: 'B', name: 'Afternoons', credits: null, courses: [{ sectionId: 'F26-CS101-02', courseId: 'CS101', number: '02', days: ['M', 'W', 'F'], start: '13:00', end: '13:50', modality: 'In person' }], rules: [{ id: 'credits', level: 'must', met: false, label: '12 to 18 credits' }] },
  ],
}
const dated = (extra = {}, language = 'en-US', ui) => ({ ...state({ status: 'loaded', data: { data: { ...DATA, registration: { ...REGISTRATION, ...extra } } } }, language), scheduleNow: '2026-11-10T15:00:00Z', viewState: { registrationUi: { compare: true, dates: true, ...ui } } })

test('the college\'s dates are listed in date order with past dates apart, a days-left count and a next step on each', () => {
  const out = html(dated())
  assert.match(out, /data-registration-dates="server"/)
  const upcoming = [...out.matchAll(/data-event="([a-z-]+)" data-past="false"/g)].map((m) => m[1])
  assert.deepEqual(upcoming, ['payment-due', 'registration-closes'])
  const pastRows = [...out.slice(out.indexOf('data-registration-past')).matchAll(/data-event="([a-z-]+)" data-past="true"/g)].map((m) => m[1])
  assert.deepEqual(pastRows, ['registration-opens', 'advising-check-in'], 'past dates are apart, latest first')
  assert.match(out, /21 days left/); assert.match(out, /38 days left/)
  assert.match(out, /Past dates \(2\)/)
  assert.match(out, /data-action="navigate" data-route="money"[^>]*>[^<]*Open Money/)
  assert.match(out, /5:00 PM/); assert.match(out, /America\/New_York/)
  assert.doesNotMatch(out, /BIO 310|CHEM 202|Fall schedule options|\[object Object\]|undefined/)
})

test('the options are compared on one table with each rule as must meet or nice to have, held names as written', () => {
  const out = html(dated())
  assert.match(out, /data-registration-options="server"/); assert.match(out, /data-registration-compare/)
  assert.match(out, /Option A: Mornings/); assert.match(out, /Option B: Afternoons/)
  assert.match(out, /data-rules="must"[^]*12 to 18 credits[^]*data-rules="nice"[^]*Friday off[^]*data-rules="note"[^]*No evening class/)
  assert.match(out, /data-credits="A">7</); assert.match(out, /data-credits="B">Not provided</)
  assert.match(out, /<strong>CS101<\/strong> <small>Tue Thu 9:30 AM–10:45 AM/)
  assert.match(out, /Must meet/); assert.match(out, /Nice to have/); assert.match(out, /Not met/)
  assert.doesNotMatch(out, /Checks we ran/)
})

test('choosing an option shows its effect and saves only after confirmation, as the schedule-plan request', async () => {
  const calls = []
  const box = { state: dated() }
  const store = { getState: () => box.state, setViewState: (patch) => { box.state = { ...box.state, viewState: { ...box.state.viewState, ...patch } }; return { ok: true } }, change: async (path, body) => { calls.push([path, body]); return { status: 202, body: {} } } }
  const click = registrationBindings.click
  assert.deepEqual(await click['registration-plan-send'](store, { dataset: { option: 'A' } }), { ok: false, code: 'NOT_CONFIRMED' })
  assert.deepEqual(await click['registration-pick'](store, { dataset: { option: 'ZZ' } }), { ok: false, code: 'UNKNOWN_OPTION' })
  await click['registration-pick'](store, { dataset: { option: 'A' } })
  assert.equal(calls.length, 0, 'picking only opens the confirmation')
  const confirm = html(box.state)
  assert.match(confirm, /data-registration-confirm="A"/); assert.match(confirm, /Option A is 7 credits, compared with 6 credits registered now/)
  assert.match(confirm, /saves a plan and registers you for nothing/); assert.match(confirm, /until registration closes on December 18, 2026/)
  assert.deepEqual(await click['registration-plan-send'](store, { dataset: { option: 'B' } }), { ok: false, code: 'NOT_CONFIRMED' }, 'only the option on the confirmation')
  assert.deepEqual(await click['registration-plan-send'](store, { dataset: { option: 'A' } }), { ok: true })
  assert.deepEqual(calls, [[ACTION_PATHS.schedulePlan, { payload: { term: 'F26', optionId: 'A', sections: ['F26-CS101-01', 'F26-MA110-01'], credits: 7 }, goal: 'Save my schedule plan' }]])
  assert.equal(ACTION_PATHS.schedulePlan, '/v1/registration/schedule-plan')
  const after = html(box.state)
  assert.match(after, /data-registration-notice="sent"/); assert.match(after, /registers you for nothing/); assert.match(after, /Plan request sent/)
  assert.doesNotMatch(after, /data-registration-confirm/)
})

test('a refused plan request says nothing was sent and keeps the options; cancelling changes nothing', async () => {
  const box = { state: dated() }
  const store = { getState: () => box.state, setViewState: (patch) => { box.state = { ...box.state, viewState: { ...box.state.viewState, ...patch } }; return { ok: true } }, change: async () => ({ status: 403, body: { error: { code: 'CONSENT_REQUIRED' } } }) }
  await registrationBindings.click['registration-pick'](store, { dataset: { option: 'B' } })
  assert.match(html(box.state), /Option B is not provided|The college has not provided the credits for option B/)
  await registrationBindings.click['registration-cancel'](store)
  assert.doesNotMatch(html(box.state), /data-registration-confirm/)
  await registrationBindings.click['registration-pick'](store, { dataset: { option: 'A' } })
  assert.deepEqual(await registrationBindings.click['registration-plan-send'](store, { dataset: { option: 'A' } }), { ok: false, code: 'CONSENT_REQUIRED' })
  const out = html(box.state)
  assert.match(out, /data-registration-notice="refused"/); assert.match(out, /Nothing was sent/); assert.match(out, /data-registration-compare/)
})

test('with no dates or options from the college it says so and shows no demonstration date or option', () => {
  for (const held of [{ status: 'loaded', data: { data: DATA } }, { status: 'loaded', data: { data: { ...DATA, registration: null } } }, { status: 'loaded', data: { data: { found: false } } }]) {
    const out = html({ ...state(held), scheduleNow: '2026-11-10T15:00:00Z' })
    assert.match(out, /data-registration-dates="none"/); assert.match(out, /has not provided registration dates/)
    assert.match(out, /data-registration-options="none"/); assert.match(out, /has not provided schedule options/)
    assert.doesNotMatch(out, /Registration opens|Registration closes|Advising check-in|Payment due|BIO 310|Option A|Fall schedule options|data-registration-compare/)
  }
})

test('a student with no classes on file still sees the college\'s dates and options', () => {
  const out = html({ ...state({ status: 'loaded', data: { data: { found: false, registration: REGISTRATION } } }), scheduleNow: '2026-11-10T15:00:00Z', viewState: { registrationUi: { compare: true, dates: true } } })
  assert.match(out, /data-registration-status="none"/); assert.match(out, /data-registration-dates="server"/); assert.match(out, /data-registration-compare/)
})

test('after the registration close date the options give way to a closed notice and past dates stay apart', () => {
  const out = html({ ...dated(), scheduleNow: '2026-12-20T15:00:00Z' })
  assert.match(out, /Registration is closed, so there is no choice to make/); assert.doesNotMatch(out, /data-registration-compare/)
  assert.match(out, /Nothing is coming up/)
})

test('options naming unpublished classes are reported as not shown, never shown part way', () => {
  const out = html(dated({ withheldOptions: ['C', 'D'], options: [] }))
  assert.match(out, /2 options are not shown because they name classes the college has not published/); assert.match(out, /data-registration-options="none"/)
})

test('Spanish shows dates, options and the confirmation whole, with the college\'s own words as written', async () => {
  const out = html(dated({}, 'es-US', { pending: 'A', sent: null, notice: null }))
  assert.match(out, /Próximamente/); assert.match(out, /Faltan 21 días/)
  assert.match(out, /Opciones de horario/); assert.match(out, /Debe cumplir/); assert.match(out, /Opción A: Mornings/)
  assert.match(out, /Mornings/); assert.match(out, /12 to 18 credits/)
  assert.match(out, /Guarda un plan y no lo inscribe en nada/)
  assert.match(out, /mar\.? jue\.? 9:30/)
  assert.doesNotMatch(out, /Option A:|Must meet|days left/)
})

test('the Spanish and English catalogs have the same keys, including every message this screen adds', () => {
  assert.deepEqual(Object.keys(REGISTRATION_MESSAGES['es-US']).sort(), Object.keys(REGISTRATION_MESSAGES['en-US']).sort())
  assert.deepEqual(Object.keys(SCHEDULE_MESSAGES['es-US']).sort(), Object.keys(SCHEDULE_MESSAGES['en-US']).sort())
  for (const key of ['datesNone', 'optionsNone', 'confirmSave', 'sent', 'refused', 'sentMark', 'confirmYes']) assert.ok(REGISTRATION_MESSAGES['es-US'][`registration.server.${key}`] && REGISTRATION_MESSAGES['es-US'][`registration.server.${key}`] !== REGISTRATION_MESSAGES['en-US'][`registration.server.${key}`], key)
})
