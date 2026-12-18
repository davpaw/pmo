import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { studentModule } from './index.js'
import { ACCEPTANCE_MESSAGES } from './acceptance-copy.js'
import { DEGREE_MESSAGES } from './degree-copy.js'
import { PACES, degreeOf, termEnd, termsFor, whatIf } from './degree-model.js'
import { renderProgress } from './degree-view.js'
import { degreeBindings } from './degree-actions.js'
import { ACTION_PATHS } from './connected-actions.js'

// Step 8.27.14: the Degree progress screen shows the audit's own fields in their units, an unofficial what-if and a confirmed draft.
const clock = () => new Date('2026-12-08T14:00:00Z')
const demo = (language = 'en-US') => { const store = createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'America/New_York' } }); store.navigate('progress'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
// The platform's own audit, as the academics service returns it for a student with requirements loaded.
const audit = (over = {}) => ({ found: true, studentId: 'S1', major: "Gender, Sexuality, and Women's Studies, BA", currentMajor: 'x', cohortYear: 2025, creditsEarned: 22, transferCreditsApplied: 0, waiversApplied: 0, creditsToGraduate: 120, creditsLeft: 98, coreRequired: 12, coreDone: 4,
  coreRemaining: [{ id: 'ENGCMP0203', code: 'ENGCMP 0203', title: 'Seminar in Composition: Gender Studies', credits: 3 }, { id: 'SOC0436', code: 'SOC 0436', title: 'Social Aspects of Sexuality', credits: 3 }], electiveOptions: 21,
  projection: { basis: 'modeled', termsNeeded: 7, termsAvailable: 6, onTrack: false, assumes: '15 credits a term, 120 to graduate', ruleSource: 'published-program-rule' }, advisor: { id: 'E1', name: 'Gabriela Ibrahim', interim: false }, ...over })
const connected = (data = audit(), extra = {}) => ({ role: 'student', remote: true, route: 'progress', preferences: { language: 'en-US', locale: 'en-US', timeZone: 'America/New_York' }, scheduleNow: '2026-12-08T14:00:00Z', viewState: {}, resources: { 'highered.academics.degree-progress': { status: 'loaded', data: { data } } }, ...extra })
const html = (state) => toHtml(renderProgress(state))

test('terms and finish months: fall ends in December and spring in May, counted from the next term', () => {
  assert.deepEqual(termEnd('2026-12-08', 1), { year: 2027, month: 5 }); assert.deepEqual(termEnd('2026-12-08', 2), { year: 2027, month: 12 }); assert.deepEqual(termEnd('2026-12-08', 7), { year: 2030, month: 5 })
  assert.deepEqual(termEnd('2027-02-01', 1), { year: 2027, month: 5 }); assert.deepEqual(termEnd('2027-09-01', 1), { year: 2027, month: 12 })
  assert.equal(termsFor(98, 15), 7); assert.equal(termsFor(0, 15), 0); assert.equal(termsFor(10, 0), 0)
})

test('connected: each group shows its own unit, completed and left, from the audit', () => {
  const model = degreeOf(connected()), out = html(connected())
  assert.deepEqual(model.groups.map((group) => [group.id, group.unit, group.done, group.total]), [['core', 'courses', 4, 12], ['credits', 'credits', 22, 120]])
  assert.match(out, /4 of 12 courses done, 8 left/); assert.match(out, /22 of 120 credits done, 98 left/)
  assert.match(out, /2 required courses and 98 credits left to graduate/)
  assert.doesNotMatch(out, /Courses you are taking now are not counted yet/, 'that line is in the page explanation (8.2.38)')
  assert.doesNotMatch(out, /\.\./); assert.doesNotMatch(out, /BA\.\./)
  assert.match(out, /Finish: May 2030/); assert.match(out, /An estimate, not official/)
  assert.doesNotMatch(out, /Alex Rivera|Biology/)
})

test('connected: requirements the college has not loaded are said so and not shown as none left', () => {
  const state = connected(audit({ coreRequired: null, coreDone: null, coreRemaining: null, electiveOptions: null, requirements: 'not loaded' })), out = html(state)
  assert.match(out, /data-degree-not-loaded/); assert.match(out, /does not mean you have none left/); assert.doesNotMatch(out, /No required courses are left/)
  assert.match(out, /Not loaded yet/); assert.match(out, /98 credits left to graduate/)
  assert.match(html(connected(audit({ coreRemaining: [], coreDone: 12 }))), /No required courses are left/)
})

test('the what-if moves the finish by whole terms and is always labelled unofficial', () => {
  const model = degreeOf(connected())
  assert.deepEqual(whatIf(model, 18), { pace: 18, terms: 6, finish: { year: 2029, month: 12 }, shift: -1 })
  assert.deepEqual(whatIf(model, 15), { pace: 15, terms: 7, finish: { year: 2030, month: 5 }, shift: 0 })
  assert.equal(whatIf(model, 9).shift, 4)
  const shown = html(connected(audit(), { viewState: { degreeUi: { pace: 18 } } }))
  assert.match(shown, /At 18 credits a term you would need 6 terms\. Finish: December 2029\. That is 1 term sooner than your current pace/); assert.match(shown, /data-degree-unofficial/); assert.match(shown, /Unofficial estimate/)
  assert.match(html(connected(audit(), { viewState: { degreeUi: { pace: 9 } } })), /That is 4 terms later than your current pace/)
  assert.match(html(connected()), /data-degree-unofficial/, 'the label shows before any what-if')
})

test('demo: the fixture degree has units, one summary with no doubled stop, and a what-if against its own finish', () => {
  const store = demo(), out = page(store)
  assert.match(out, /Biology B\.S\.: 5 required courses and 17 credits left to graduate\./); assert.doesNotMatch(out, /B\.S\.\./)
  assert.match(out, /28 of 40 credits done, 12 left/); assert.match(out, /Finish: May 2028/)
  assert.equal((out.match(/<h1/g) ?? []).length, 1)
  const model = degreeOf(store.getState())
  assert.deepEqual(whatIf(model, 6), { pace: 6, terms: 3, finish: { year: 2028, month: 12 }, shift: 1 })
})

test('es-US: the screen and the what-if are in Spanish with the locale\'s month names', () => {
  const store = demo('es-US'), out = page(store)
  assert.match(out, /Avance del título/); assert.match(out, /Finalización: mayo de 2028/); assert.match(out, /Estimación no oficial/); assert.match(out, /28 de 40 créditos hechos, faltan 12/)
  assert.doesNotMatch(out, /Degree progress<\/h1>/)
})

test('the English and Spanish catalogs have the same keys and are in the shared catalog', () => {
  assert.deepEqual(Object.keys(DEGREE_MESSAGES['es-US']).sort(), Object.keys(DEGREE_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const key of Object.keys(DEGREE_MESSAGES[language])) assert.equal(ACCEPTANCE_MESSAGES[language][key], DEGREE_MESSAGES[language][key])
})

const harness = (state, answer = { status: 202, body: { proposal: { id: 'p' } } }) => {
  const box = { state }, calls = []
  return { box, calls, store: { getState: () => box.state, setViewState: (patch) => { box.state = { ...box.state, viewState: { ...box.state.viewState, ...patch } }; return { ok: true } }, change: async (path, body) => { calls.push([path, body]); return answer } } }
}
const withForm = (values) => { globalThis.FormData = class { get(name) { return values[name] ?? null } getAll(name) { return [].concat(values[name] ?? []) } } }

test('connected: the plan is drafted, reviewed and only then sent to the governed academic-plan path with known courses', async () => {
  const { box, calls, store } = harness(connected())
  assert.deepEqual(await degreeBindings.click['degree-plan-send'](store), { ok: false, code: 'NOT_CONFIRMED' })
  await degreeBindings.click['degree-plan-open'](store)
  assert.match(html(box.state), /data-degree-plan/)
  withForm({ course: [] }); await degreeBindings.submit['degree-plan'](store, {})
  assert.equal(box.state.viewState.degreeUi.confirm, false); assert.match(html(box.state), /Choose at least one course to plan/)
  withForm({ course: ['SOC0436', 'NOT-A-COURSE'] }); await degreeBindings.submit['degree-plan'](store, {})
  assert.deepEqual(box.state.viewState.degreeUi.plan, ['SOC0436']); assert.match(html(box.state), /data-degree-plan-review/); assert.equal(calls.length, 0, 'nothing is sent before the send')
  assert.deepEqual(await degreeBindings.click['degree-plan-send'](store), { ok: true })
  assert.deepEqual(calls, [[ACTION_PATHS.academicPlan, { payload: { courses: ['SOC0436'] }, goal: 'Plan my next term' }]])
  assert.equal(ACTION_PATHS.academicPlan, '/v1/academics/academic-plan'); assert.match(html(box.state), /data-degree-notice="sent"/)
})

test('connected: a refusal is shown and the student returns to the plan; an unknown pace is ignored', async () => {
  const { box, store } = harness(connected(audit(), { viewState: { degreeUi: { plan: ['SOC0436'], confirm: true, pace: null, notice: null } } }), { status: 403, body: { error: { code: 'CONSENT_REQUIRED' } } })
  assert.deepEqual(await degreeBindings.click['degree-plan-send'](store), { ok: false, code: 'CONSENT_REQUIRED' })
  assert.equal(box.state.viewState.degreeUi.confirm, false); assert.equal(box.state.viewState.degreeUi.notice.code, 'CONSENT_REQUIRED')
  withForm({ pace: '99' }); assert.deepEqual(degreeBindings.submit['degree-whatif'](store, {}), { ok: false, code: 'PACE_INVALID' })
  withForm({ pace: String(PACES[0]) }); await degreeBindings.submit['degree-whatif'](store, {}); assert.equal(box.state.viewState.degreeUi.pace, PACES[0])
})

test('connected statuses: loading, no record and unavailable read plainly and never show demonstration data', () => {
  const held = (status, data) => ({ ...connected(), resources: { 'highered.academics.degree-progress': { status, ...(data ? { data } : {}) } } })
  assert.match(html(held('loading')), /Loading your degree progress/)
  assert.match(html(held('no-result', { data: { found: false } })), /No academic record is on file/)
  assert.match(html(held('not-loaded')), /not a sign that you have completed nothing/)
  for (const state of [held('loading'), held('not-loaded')]) assert.doesNotMatch(html(state), /Biology|Alex Rivera/)
})

test('the demonstration plan is a local draft and nothing is sent; the route draws from the audit read', async () => {
  const store = demo(); withForm({ course: ['BIO 310'] })
  await degreeBindings.click['degree-plan-open'](store); await degreeBindings.submit['degree-plan'](store, {})
  assert.deepEqual(await degreeBindings.click['degree-plan-send'](store), { ok: true })
  assert.match(page(store), /In the demonstration nothing is sent/)
  assert.deepEqual(studentModule.platform.screens.progress.reads.map((read) => read.id), ['highered.academics.degree-progress']); assert.equal(studentModule.platform.routes.progress, undefined)
  assert.equal(studentModule.platform.domain.allows(ACTION_PATHS.academicPlan, 'POST'), true)
})
