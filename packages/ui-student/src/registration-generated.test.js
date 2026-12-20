import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { renderRegistrationRoute } from './views.js'
import { SCHEDULE_UNIT } from './registration-server-view.js'
import { REGISTRATION_MESSAGES } from './registration-copy.js'
import { registrationBindings } from './registration-actions.js'
import { ACTION_PATHS } from './connected-actions.js'

// Step 8.27.51: the options the platform generated are drawn beside the college's, as proposals, with each rule met, not met or cannot be checked.
const course = (sectionId, courseId, days = ['M', 'W'], start = '09:00', end = '09:50') => ({ sectionId, courseId, number: '01', days, start, end, modality: 'In person' })
const REGISTRATION = {
  term: 'F26', timeZone: 'America/New_York', today: '2026-11-10',
  dates: [{ id: 'registration-opens', kind: 'registration', day: '2026-11-02', time: '08:00' }, { id: 'registration-closes', kind: 'registration', day: '2026-12-18', time: '17:00' }],
  options: [{ id: 'A', name: 'Mornings', credits: 7, courses: [course('F26-CS101-01', 'CS101')], rules: [{ id: 'credits', level: 'must', met: true, label: '12 to 18 credits' }] }],
  withheldOptions: [],
}
const GENERATED = {
  status: 'generated', term: 'F26', proposal: true, solver: { limit: 'reference', status: 'optimal' }, withheldOptions: [{ id: 'gen-afternoons', brokenRuleIds: ['load'] }],
  options: [
    { id: 'gen-mornings', strategy: 'mornings', credits: 6, courses: [course('F26-MA110-01', 'MA110'), course('F26-EN101-01', 'EN101', ['Tu', 'Th'], '08:30', '09:45')], rules: [{ id: 'load', level: 'must', label: '3 to 9 credits', met: true }, { id: 'nofri', level: 'nice', label: 'No Fridays', met: false }, { id: 'odd', level: 'nice', label: 'A rule nobody can check', met: null }] },
    { id: 'gen-fewest-days', strategy: 'fewest-days', credits: 4, courses: [course('F26-PH101-01', 'PH101', ['Tu', 'Th'])], rules: [{ id: 'load', level: 'must', label: '3 to 9 credits', met: true }] },
  ],
}
const DATA = { found: true, credits: 6, canRegister: true, waitlist: [], holds: [], meetings: [{ id: 'a', courseId: 'ENGCMP0203', number: '01', days: ['M'], start: '08:00', end: '08:50', credits: 3 }] }
const shown = (generated, language = 'en-US', ui) => ({
  role: 'student', remote: true, preferences: { language, locale: language, timeZone: 'America/New_York' }, scheduleNow: '2026-11-10T15:00:00Z',
  resources: { [SCHEDULE_UNIT]: { status: 'loaded', data: { data: { ...DATA, registration: { ...REGISTRATION, ...(generated === undefined ? {} : { generated }) } } } } },
  viewState: { registrationUi: { compare: true, ...ui } },
})
const page = (state) => toHtml(renderRegistrationRoute(state))

test('generated options are drawn as proposals beside the college\'s, with each rule met, not met or cannot be checked', () => {
  const out = page(shown(GENERATED))
  assert.match(out, /data-registration-options="server"/); assert.match(out, /data-registration-generated="generated"/)
  const generated = out.slice(out.indexOf('data-registration-generated'))
  assert.match(generated, /Options built for you/); assert.match(generated, />Proposal</)
  assert.match(generated, /Option G1: Mornings first/); assert.match(generated, /Option G2: Fewest days on campus/)
  assert.match(generated, /data-rule="load"[^]*Met/); assert.match(generated, /data-rule="nofri"[^]*Not met/)
  assert.match(generated, /data-rule-result="unchecked"[^]*Cannot be checked/)
  assert.match(generated, /one built option is not shown because it broke a rule you must meet|1 built option is not shown/)
  assert.match(generated, /data-generated-solver/)
  assert.match(out, /Option A: Mornings/, 'the college\'s own option is still there')
  assert.doesNotMatch(out, /gen-mornings|\[object Object\]|undefined/)
})

test('an unavailable block says plainly why, for every reason, and draws no option', () => {
  for (const [reason, words] of [['no_rules', /has not recorded rules/], ['unverifiable_rule', /cannot be checked \(odd\)/], ['no_credit_limit', /credit maximum/], ['hold', /hold blocks/], ['no_sections', /no open class fits/], ['none_meets_rules', /No option built for you meets/], ['error', /could not be built/]]) {
    const out = page(shown({ status: 'unavailable', reason, ruleIds: ['odd'], options: [], withheldOptions: [] }))
    const generated = out.slice(out.indexOf('data-registration-generated'))
    assert.match(generated, new RegExp(`data-generated-reason="${reason}"`)); assert.match(generated, words); assert.doesNotMatch(generated, /data-option-head="G/)
  }
})

test('a read with no generated block draws nothing new, and a closed window draws none', () => {
  assert.doesNotMatch(page(shown(undefined)), /data-registration-generated/)
  const closed = shown(GENERATED); closed.resources[SCHEDULE_UNIT].data.data.registration.dates = [{ id: 'registration-closes', kind: 'registration', day: '2026-11-01', time: '08:00' }]
  assert.doesNotMatch(page(closed), /data-registration-generated/)
})

test('Spanish shows the same block in Spanish and both catalogs have the same keys', () => {
  const out = page(shown(GENERATED, 'es-US'))
  assert.match(out, /Opciones creadas para usted/); assert.match(out, /Propuesta/); assert.match(out, /Opción G1: Primero las mañanas/); assert.match(out, /No se puede comprobar/)
  assert.deepEqual(Object.keys(REGISTRATION_MESSAGES['es-US']).sort(), Object.keys(REGISTRATION_MESSAGES['en-US']).sort())
})

test('picking a generated option opens the confirmation, and saving sends only the schedule-plan request with the platform\'s id', async () => {
  const calls = []
  const box = { state: shown(GENERATED) }
  const store = { getState: () => box.state, setViewState: (patch) => { box.state = { ...box.state, viewState: { ...box.state.viewState, ...patch } }; return { ok: true } }, change: async (path, body) => { calls.push([path, body]); return { status: 202, body: {} } } }
  const click = registrationBindings.click
  await click['registration-pick'](store, { dataset: { option: 'G1' } })
  assert.equal(calls.length, 0, 'picking only opens the confirmation')
  const confirm = page(box.state)
  assert.match(confirm, /data-registration-confirm="G1"/); assert.match(confirm, /Option G1 is 6 credits/); assert.match(confirm, /saves a plan and registers you for nothing/)
  assert.deepEqual(await click['registration-plan-send'](store, { dataset: { option: 'G2' } }), { ok: false, code: 'NOT_CONFIRMED' })
  assert.deepEqual(await click['registration-plan-send'](store, { dataset: { option: 'G1' } }), { ok: true })
  assert.deepEqual(calls, [[ACTION_PATHS.schedulePlan, { payload: { term: 'F26', optionId: 'gen-mornings', sections: ['F26-MA110-01', 'F26-EN101-01'], credits: 6 }, goal: 'Save my schedule plan' }]], 'one request, to the existing plan route')
  assert.match(page(box.state), /Your plan request for option G1 was sent/)
})
