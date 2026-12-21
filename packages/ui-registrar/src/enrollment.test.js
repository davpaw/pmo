import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { registrarModule } from './index.js'
import { ENROLLMENT_MESSAGES } from './enrollment-copy.js'
import { renderEnrollment } from './views-enrollment.js'
import { enrollmentBindings } from './enrollment-actions.js'
import { createRegistrarApi } from './api.js'

// Step 8.23.13: the registrar Enrollment screen. Program and term, checklists with owners, holds with owners and age,
// a reason that is drafted and edited, and a hold that clears only after the effect is confirmed.
const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = (preferences) => createHost({ modules: [registrarModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const bodyOf = (store) => toHtml(renderEnrollment(store.getState()))
const form = (dataset, values) => ({ dataset, elements: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === 'boolean' ? { checked: value } : { value }])) })
const el = (dataset, extra = {}) => ({ dataset, ...extra })
/** A student opened by the Clear hold or Checklist button: only then are the checklist and the reason form on screen. */
const opened = (store, appId) => store.setEnrollmentUi({ ...store.getState().enrollmentUi, open: appId })

test('the English and Spanish messages have the same keys, and every message the screen asks for exists', () => {
  assert.deepEqual(Object.keys(ENROLLMENT_MESSAGES['es-US']).sort(), Object.keys(ENROLLMENT_MESSAGES['en-US']).sort())
  const dir = fileURLToPath(new URL('.', import.meta.url))
  const used = new Set()
  for (const file of ['views-enrollment.js', 'enrollment-model.js', 'index.js', 'api.js']) {
    for (const match of readFileSync(`${dir}${file}`, 'utf8').matchAll(/\b(?:say_|say|sayPlain\(state\)|say\(state\))\(\s*'([a-z][A-Za-z.]+)'/g)) used.add(match[1])
  }
  for (const id of ['stage.admitted', 'stage.waitlisted', 'stage.enrolled', 'stage.registered', 'stage.declined', 'item.aid', 'item.health', 'item.orientation', 'define.seats', 'define.offers', 'define.waitlisted', 'define.enrolled', 'define.registered']) used.add(id)
  assert.ok(used.size > 30)
  for (const id of used) assert.ok(id in ENROLLMENT_MESSAGES['en-US'], `missing ${id}`)
})

test('the screen uses design tokens and no hex colours', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url))
  for (const file of readdirSync(dir).filter((name) => /^(views-enrollment|enrollment-.*)\.js$/.test(name))) assert.doesNotMatch(readFileSync(`${dir}${file}`, 'utf8'), /#[0-9a-fA-F]{3,8}\b(?!-)/, file)
})

test('the screen shows the counts and one h1, and the glossary is About this page, not on screen', () => {
  const store = standalone()
  store.navigate('enrollment')
  const out = bodyOf(store)
  assert.equal((out.match(/<h1\b/g) || []).length, 1)
  assert.match(out, /data-stat="seats">2</)
  assert.match(out, /data-stat="offers">1</)
  assert.match(out, /data-stat="enrolled">1</)
  assert.match(out, /Offers out/)
  assert.doesNotMatch(out, /Students who are admitted and have an offer|data-enrollment-define|Holds are kept apart/)
  assert.doesNotMatch(out, /undefined|\[object Object\]|NaN/)
})

test('a checklist lists its items and who owns each, from the record', () => {
  const store = standalone()
  store.navigate('enrollment')
  assert.doesNotMatch(bodyOf(store), /data-checklist=/, 'the items are not on screen until a student is opened')
  assert.match(bodyOf(store), /0 of 4 done/)
  opened(store, 'app-sofia')
  const out = bodyOf(store)
  const sofia = out.slice(out.indexOf('data-app="app-sofia"'), out.indexOf('data-app="app-chen"'))
  assert.match(sofia, /0 of 4 done/)
  for (const id of ['offer', 'aid', 'health', 'orientation']) assert.match(sofia, new RegExp(`data-item="${id}" data-done="false"`))
  assert.match(sofia, /Accept the offer and pay the \$300 deposit/)
  assert.match(sofia, /Owner: The student/)
  opened(store, 'app-chen')
  const chen = bodyOf(store).slice(bodyOf(store).indexOf('data-app="app-chen"'))
  assert.match(chen, /4 of 4 done/)
  const state = { ...store.getState(), applications: store.getState().applications.map((app) => (app.id === 'app-sofia' ? { ...app, matric: { health: false, orientation: false }, holds: [] } : app)) }
  assert.match(toHtml(renderEnrollment(state)), /Owner: The student/)
})

const second = (state) => ({
  ...state,
  applications: [
    ...state.applications,
    { ...state.applications.find((app) => app.id === 'app-sofia'), id: 'app-ana', name: 'Ana Ruiz', program: 'History B.A.', term: 'Fall 2027', stage: 'waitlisted', holds: [] },
    { ...state.applications.find((app) => app.id === 'app-sofia'), id: 'app-bo', name: 'Bo Lee', program: 'History B.A.', term: 'Fall 2027', stage: 'admitted', holds: [] },
    { ...state.applications.find((app) => app.id === 'app-sofia'), id: 'app-cy', name: 'Cy Park', program: 'History B.A.', term: 'Fall 2027', stage: 'admitted', holds: [] },
  ],
})

test('choosing a program and term updates the counts, and seats not on file say so', () => {
  const store = standalone()
  store.navigate('enrollment')
  const base = second(store.getState())
  const out = toHtml(renderEnrollment({ ...base, enrollmentUi: { program: 'History B.A.', term: 'Fall 2027' } }))
  assert.match(out, /data-program="History B\.A\." data-term="Fall 2027"/)
  assert.match(out, /data-stat="offers">2</)
  assert.match(out, /data-stat="waitlisted">1</)
  assert.match(out, /data-stat="enrolled">0</)
  assert.match(out, /data-stat="seats">Not loaded</)
  assert.match(out, /data-seats-not-loaded/)
  assert.doesNotMatch(out, /Chen Wei/)
  assert.match(out, /<option value="History B\.A\." selected>/)
  // A pair with no data at all is the not-loaded state, not a screen of zeros.
  const none = toHtml(renderEnrollment({ ...base, enrollmentUi: { program: 'History B.A.', term: 'Spring 2027' } }))
  assert.match(none, /data-enrollment-state="not-loaded"/)
  assert.match(none, /role="status"/)
  assert.doesNotMatch(none, /data-stat=/)
  assert.match(none, /id="enrollment-term"/)
})

test('the switcher and the filter change only what is shown, through the store', () => {
  const store = standalone()
  store.navigate('enrollment')
  const before = JSON.stringify(store.getState().applications)
  enrollmentBindings.change['enrollment-select'](store, { name: 'term', value: 'Fall 2027' })
  assert.equal(store.getState().enrollmentUi.term, 'Fall 2027')
  enrollmentBindings.change['enrollment-holds-only'](store, { checked: true })
  assert.equal(store.getState().enrollmentUi.holdsOnly, true)
  assert.equal(enrollmentBindings.change['enrollment-select'](store, { name: 'role', value: 'x' }).ok, false)
  assert.equal(JSON.stringify(store.getState().applications), before)
})

test('a holds-only filter shows only students with a hold, with the age of each hold', () => {
  const store = standalone()
  store.navigate('enrollment')
  const state = store.getState()
  const aged = { ...state, enrollmentNow: '2026-10-18T14:00:00Z', applications: state.applications.map((app) => (app.id === 'app-chen' ? { ...app, holds: app.holds.map((hold) => ({ ...hold, placedAt: '2026-10-08T00:00:00Z' })) } : app)) }
  const all = toHtml(renderEnrollment(aged))
  assert.match(all, /data-app="app-sofia"/)
  assert.match(all, /Open for 10 days/)
  const only = toHtml(renderEnrollment({ ...aged, enrollmentUi: { holdsOnly: true } }))
  assert.doesNotMatch(only, /data-app="app-sofia"/)
  assert.match(only, /data-app="app-chen"/)
  assert.match(only, /data-holds-summary>1 hold</)
  assert.match(toHtml(renderEnrollment({ ...state, enrollmentUi: { holdsOnly: true } })), /Age not recorded/)
  const none = toHtml(renderEnrollment({ ...state, applications: state.applications.map((app) => ({ ...app, holds: [] })), enrollmentUi: { holdsOnly: true } }))
  assert.match(none, /data-holds-summary>No holds<|No holds/)
})

test('a reason is drafted from the evidence, is editable, and a hold clears only after the effect is confirmed', () => {
  const store = standalone()
  store.navigate('enrollment')
  const ids = { id: 'app-chen', hold: 'hold-id' }
  assert.doesNotMatch(bodyOf(store), /data-form="clear-hold"/, 'the reason form is on screen only after Clear hold')
  enrollmentBindings.click['enrollment-open'](store, el({ id: 'app-chen' }))
  assert.equal(store.getState().enrollmentUi.open, 'app-chen')
  assert.match(bodyOf(store), /data-form="clear-hold"/)
  // Drafting writes text into the box and nothing else.
  enrollmentBindings.click['enrollment-draft'](store, el(ids))
  const draft = store.getState().enrollmentUi.drafts['hold-id']
  assert.match(draft, /Identity document not verified/)
  assert.match(draft, /4 of 4/)
  assert.equal(store.getState().applications.find((app) => app.id === 'app-chen').holds.length, 1)
  assert.match(bodyOf(store), />Cleared after reviewing the evidence on file/)
  // An empty reason is refused on the page.
  enrollmentBindings.submit['clear-hold'](store, form(ids, { reason: '  ' }))
  assert.equal(store.getState().enrollmentUi.error.code, 'reason')
  assert.match(bodyOf(store), /role="alert"[^>]*>Write a reason/)
  // The edited reason (not the draft) goes to the confirmation, which states the effect and clears nothing.
  enrollmentBindings.submit['clear-hold'](store, form(ids, { reason: `${draft} Seen in person.` }))
  assert.equal(store.getState().applications.find((app) => app.id === 'app-chen').holds.length, 1)
  const confirm = bodyOf(store)
  assert.match(confirm, /data-form="confirm-clear-hold"/)
  assert.match(confirm, /Seen in person\./)
  assert.match(confirm, /removes the hold and the college treats it as resolved\. Chen Wei can then register\. Your reason is shown to the student and recorded in the audit log/)
  assert.doesNotMatch(confirm, /data-form="clear-hold"/)
  // Without the confirmation ticked nothing is cleared.
  enrollmentBindings.submit['confirm-clear-hold'](store, form(ids, { effect: false }))
  assert.equal(store.getState().enrollmentUi.error.code, 'effect')
  assert.equal(store.getState().applications.find((app) => app.id === 'app-chen').holds.length, 1)
  // Back keeps the edit.
  enrollmentBindings.click['enrollment-back'](store)
  assert.equal(store.getState().enrollmentUi.pending, null)
  assert.match(store.getState().enrollmentUi.drafts['hold-id'], /Seen in person\./)
  enrollmentBindings.submit['clear-hold'](store, form(ids, { reason: store.getState().enrollmentUi.drafts['hold-id'] }))
  enrollmentBindings.submit['confirm-clear-hold'](store, form(ids, { effect: true }))
  const chen = store.getState().applications.find((app) => app.id === 'app-chen')
  assert.equal(chen.holds.length, 0)
  assert.equal(store.getState().enrollmentUi.pending, null)
  const entry = store.getState().ledger.at(-1)
  assert.match(JSON.stringify(entry), /Seen in person/)
  assert.ok(store.getState().notices.some((notice) => notice.appId === 'app-chen' && notice.event === 'hold-cleared'))
})

test('a hold another office owns shows its owner and no clear action, and cannot be cleared from here', () => {
  const store = standalone()
  store.navigate('enrollment')
  const state = store.getState()
  const held = { ...state, applications: state.applications.map((app) => (app.id === 'app-sofia' ? { ...app, holds: [{ id: 'hold-bursar', label: 'Balance unpaid', owner: 'Bursar' }] } : app)) }
  const out = toHtml(renderEnrollment(held))
  const sofia = out.slice(out.indexOf('data-app="app-sofia"'), out.indexOf('data-app="app-chen"'))
  assert.match(sofia, /data-hold-owner-elsewhere="true"/)
  assert.match(sofia, /Only Bursar can clear it/)
  assert.doesNotMatch(sofia, /Clear hold|<form|<textarea|enrollment-draft/)
  assert.match(sofia, />Checklist</, 'a hold another office owns offers the checklist and no clearing')
  opened(store, 'app-sofia')
  assert.doesNotMatch(toHtml(renderEnrollment({ ...held, enrollmentUi: { open: 'app-sofia' } })).slice(out.indexOf('data-app="app-sofia"'), out.indexOf('data-app="app-chen"') + 800), /data-form="clear-hold" data-id="app-sofia"/)
  // Chen's own hold has its form once the student is opened.
  assert.match(toHtml(renderEnrollment({ ...held, enrollmentUi: { open: 'app-chen' } })).slice(out.indexOf('data-app="app-chen"')), /data-form="clear-hold"/)
  const calls = []
  const fake = { getState: () => held, setEnrollmentUi: (ui) => calls.push(ui), clearHold: () => calls.push('cleared') }
  enrollmentBindings.submit['clear-hold'](fake, form({ id: 'app-sofia', hold: 'hold-bursar' }, { reason: 'Fine by me' }))
  enrollmentBindings.submit['confirm-clear-hold'](fake, form({ id: 'app-sofia', hold: 'hold-bursar' }, { effect: true }))
  assert.ok(!calls.includes('cleared'))
  assert.ok(calls.every((call) => call === 'cleared' || call.pending === null))
})

test('connected, a hold another office owns is listed without a clearance form', () => {
  const api = createRegistrarApi()
  const body = { workUnitId: 'highered.registration.schedule', data: { found: true, canRegister: false, holds: [
    { id: 'H1', label: 'Advising meeting required', owner: 'Academic Advising', revision: 'r1', blocksRegistration: true },
    { id: 'H2', label: 'Identity document not verified', owner: 'Registrar', revision: 'r2', blocksRegistration: true },
  ] } }
  const state = { preferences: { language: 'en-US', locale: 'en-US' }, identity: { status: 'loaded' }, connection: { online: true }, resources: {}, detail: { status: 'loaded', data: body } }
  const out = toHtml(api.render('detail', body, state))
  assert.match(out, /data-hold-readonly="H1"/)
  assert.match(out, /Only Academic Advising can clear it/)
  assert.doesNotMatch(out, /name="holdId" value="H1"/)
  assert.match(out, /<input type="hidden" name="holdId" value="H2"/)
  assert.match(out, /data-key="clearHold:H2"/)
})

test('the screen is in Spanish with the same structure, and records are shown as held and escaped', () => {
  const store = standalone({ language: 'es-US', locale: 'es-US', textSize: 2, dir: 'rtl' })
  store.navigate('enrollment')
  const state = store.getState()
  const rec = { ...state, applications: state.applications.map((app) => (app.id === 'app-sofia' ? { ...app, name: '<img src=x onerror=1>' } : app)) }
  const out = toHtml(renderEnrollment(rec))
  assert.match(out, /<h1>Matrícula<\/h1>/)
  assert.match(out, /Cupos disponibles/)
  assert.match(out, /0 de 4 listos/)
  const openedOut = toHtml(renderEnrollment({ ...rec, enrollmentUi: { open: 'app-sofia' } })), openedChen = toHtml(renderEnrollment({ ...rec, enrollmentUi: { open: 'app-chen' } }))
  assert.match(openedOut, /Responsable: El estudiante/)
  assert.match(openedOut, /depósito de \$300/)
  assert.match(openedChen, /Motivo \(lo ve el estudiante\)/)
  assert.match(out, /Identity document not verified/)
  assert.doesNotMatch(out, /<img src=x/)
  assert.match(out, /&lt;img src=x onerror=1&gt;/)
  enrollmentBindings.click['enrollment-draft'](store, el({ id: 'app-chen', hold: 'hold-id' }))
  assert.match(store.getState().enrollmentUi.drafts['hold-id'], /^Eliminada tras revisar la evidencia archivada de «Identity document not verified»\. La lista de matriculación tiene 4 de 4/)
  assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)))
})

test('the assistant says which students a hold blocks and why, and clears nothing', () => {
  const store = standalone()
  store.ask('Which students are blocked from registering?')
  const answer = store.getState().answer
  assert.equal(answer.title, 'Students blocked from registering')
  assert.match(answer.lines.join(' '), /Chen Wei: Identity document not verified\. Owner: Registrar\./)
  assert.equal(answer.action.route, 'enrollment')
  assert.equal(store.getState().applications.find((app) => app.id === 'app-chen').holds.length, 1)
  store.ask('Show enrollment holds')
  assert.equal(store.getState().answer.action.route, 'enrollment')
})

test('no button on the screen is without a bound action or form', () => {
  const store = standalone()
  store.navigate('enrollment')
  const out = bodyOf(store)
  for (const button of out.match(/<button\b[^>]*>/g) || []) assert.match(button, /data-action=|type="submit"/)
  for (const select of out.match(/<(select|input)\b[^>]*>/g) || []) assert.match(select, /data-change=|name="effect"|type="hidden"/)
})
