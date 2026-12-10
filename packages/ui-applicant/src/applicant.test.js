import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { applicantModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [applicantModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const mine = (store) => store.getState().applications.find((app) => app.isYou)

test('the applicant module runs alone and opens on the journey', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'applicant')
  assert.equal(store.getState().route, 'journey')
  assert.deepEqual(store.meta.routes.applicant.map((route) => route.id), ['journey', 'notices'])
  assert.doesNotMatch(page(store), /id="role-select"/)
})

test('both screens render without leaking a bad value or another applicant', () => {
  const store = standalone()
  for (const route of ['journey', 'notices']) {
    store.navigate(route)
    const html = page(store)
    assert.ok(!/undefined|\[object Object\]|NaN/.test(html), route)
    assert.ok(!/Priya|Lena|Chen|Marcus|Sofia/.test(html), `${route} showed someone else`)
  }
})

test('submitting moves the application forward and a missing item can be added after', () => {
  const store = standalone()
  assert.equal(mine(store).stage, 'prospect')
  assert.equal(store.uploadItem('passport').code, 'NOT_FOUND')
  assert.equal(store.submitApplication().ok, true)
  assert.equal(store.submitApplication().ok, false, 'already submitted')
  assert.equal(store.uploadItem('recommendation').ok, true)
  assert.equal(mine(store).file.recommendation, true)
  assert.equal(mine(store).stage, 'applicant')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('steps that depend on someone else are not ready yet', () => {
  const store = standalone()
  store.uploadItem('recommendation')
  store.submitApplication()
  assert.equal(store.acceptOffer().code, 'NOT_READY')
  assert.equal(store.respondAid('free').code, 'NOT_READY')
  assert.equal(store.register('F1').code, 'NOT_ENROLLED')
})

test('the assistant answers from the applicant\'s own file', () => {
  const store = standalone()
  store.ask('What about my aid?')
  assert.equal(store.getState().answer.title, 'Your aid')
  store.ask('Any new notices?')
  assert.match(store.getState().answer.title, /unread notice/)
  store.ask('Where am I?')
  assert.equal(store.getState().answer.action.route, 'journey')
})

test('notice preferences are the applicant\'s own and are recorded', () => {
  const store = standalone()
  assert.equal(store.setNoticePref('fax', true).code, 'NOT_FOUND')
  assert.equal(store.setNoticePref('sms', true).ok, true)
  assert.equal(store.getState().noticePrefs.sms, true)
  assert.ok(store.getState().ledger.some((entry) => entry.action === 'consent.granted'))
})

test('the applicant cannot take reviewer, aid or registrar actions', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'admit', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.releaseAid('app-sofia', 'release', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.clearHold('app-chen', 'hold-id', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.selectApplication('app-priya').code, 'POLICY_DENIED')
})

test('My application names the action, the current step, and a deadline or its absence', () => {
  const store = standalone()
  const html = page(store)
  assert.doesNotMatch(html, /\(demo\)/)
  assert.match(html, /Add recommendation|Request recommendation|Ask a recommender/)
  assert.match(html, /Step 1 of 7: Apply\. Current step\./)
  assert.match(html, /Deadline: not available yet/)
  assert.match(html, /data-form="recommender-request"/)
})

test('the screen reads in Spanish', () => {
  const store = standalone()
  store.setPreference?.('language', 'es-US')
  const state = { ...store.getState(), preferences: { ...store.getState().preferences, language: 'es-US' } }
  const html = renderAppHtml(state, store.meta)
  assert.match(html, /Paso 1 de 7/)
  assert.match(html, /Enviar solicitud/)
})

test('a recommender request needs a valid, confirmed form and is never sent without a server unit', () => {
  const store = standalone()
  const submit = applicantModule.bindings.submit['recommender-request']
  const form = (values) => ({ elements: { namedItem: (name) => ({ value: values[name] }) } })
  assert.equal(submit(store, form({ name: '', email: 'x', message: 'm' })).code, 'INVALID')
  assert.equal(submit(store, form({ name: 'Ana', email: 'ana@example.org', language: 'es', message: 'Hola' })).code, 'NOT_AVAILABLE')
  const sent = []
  const ok = submit({ requestRecommendation: (v) => (sent.push(v), { ok: true }) }, form({ name: '李', email: 'a@b.cn', language: 'en', message: 'Hi' }))
  assert.equal(ok.ok, true)
  assert.equal(sent.length, 1)
})
