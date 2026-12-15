import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { ACCEPTANCE_MESSAGES } from './acceptance-copy.js'
import { SUPPORT_MESSAGES } from './support-copy.js'
import { NEED_MAX, SUPPORT_TYPES, checkSupport, supportRequestsOf, suggestType } from './support-model.js'
import { supportBindings } from './support-actions.js'
import { ACTION_PATHS } from './connected-actions.js'

// Step 8.27.9: the Support screen offers real choices, drafts from the student's words and sends only what they confirm.
const clock = () => new Date('2026-12-08T14:00:00Z')
const demo = (language = 'en-US') => { const store = createHost({ modules: [studentModule], clock, preferences: { language, locale: language } }); store.navigate('academic-support'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const withForm = (values) => { globalThis.FormData = class { get(name) { return values[name] ?? null } } }
const form = {}

test('the screen has one h1 and lists each support type as a choice with a description and who helps', () => {
  for (const language of ['en-US', 'es-US']) {
    const out = page(demo(language))
    assert.equal((out.match(/<h1/g) ?? []).length, 1, language)
    for (const type of SUPPORT_TYPES) {
      assert.match(out, new RegExp(`data-support-type="${type}"`))
      assert.ok(out.includes(SUPPORT_MESSAGES[language][`support.type.${type}`]), `${language} ${type} name`)
      assert.ok(out.includes(SUPPORT_MESSAGES[language][`support.type.${type}.desc`]), `${language} ${type} description`)
    }
    assert.equal((out.match(/type="radio"/g) ?? []).length, 3)
    assert.match(out, /<label for="support-need">/)
  }
})

test('the English and Spanish catalogs have the same keys and every key is in the shared catalog', () => {
  assert.deepEqual(Object.keys(SUPPORT_MESSAGES['es-US']).sort(), Object.keys(SUPPORT_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const key of Object.keys(SUPPORT_MESSAGES[language])) assert.equal(ACCEPTANCE_MESSAGES[language][key], SUPPORT_MESSAGES[language][key])
})

test('a suggestion comes from the words, in both languages, and a tie or no match suggests nothing', () => {
  assert.equal(suggestType('I am failing calculus and need help this week'), 'tutoring')
  assert.equal(suggestType('Estoy reprobando cálculo'), 'tutoring')
  assert.equal(suggestType('I want to change my major before I graduate'), 'advising')
  assert.equal(suggestType('help with an essay and study habits'), 'learning-center')
  assert.equal(suggestType('hello'), null)
  assert.equal(suggestType(''), null)
  assert.equal(suggestType(undefined), null)
})

test('a request needs a type, keeps the words within the limit and sends them only when shared', () => {
  assert.deepEqual(checkSupport({ type: 'x', need: '', share: true }), { ok: false, code: 'needType' })
  assert.deepEqual(checkSupport({ type: 'tutoring', need: 'a'.repeat(NEED_MAX + 1), share: true }), { ok: false, code: 'needTooLong' })
  assert.deepEqual(checkSupport({ type: 'tutoring', need: '  help with calculus ', share: true }).payload, { supportType: 'tutoring', shareNeed: true, need: 'help with calculus' })
  assert.deepEqual(checkSupport({ type: 'tutoring', need: 'private detail', share: false }).payload, { supportType: 'tutoring', shareNeed: false }, 'words the student did not share are not sent')
  assert.deepEqual(checkSupport({ type: 'advising', need: '   ', share: true }).payload, { supportType: 'advising', shareNeed: false })
})

test('demo: suggest, review, change and send keep the draft, escape the words and list the request without a time', async () => {
  const store = demo(), submit = supportBindings.submit['support-request']
  withForm({ type: null, need: 'I am failing <b>calculus</b>', share: 'on' })
  await submit(store, form, { submitter: { value: 'suggest' } })
  let out = page(store)
  assert.match(out, /data-support-suggestion="tutoring"/)
  assert.match(out, /<input type="radio" name="type" value="tutoring" checked/)
  assert.doesNotMatch(out, /<b>calculus<\/b>/); assert.match(out, /&lt;b&gt;calculus&lt;\/b&gt;/)
  withForm({ type: 'tutoring', need: 'I am failing <b>calculus</b>', share: 'on' })
  await submit(store, form, { submitter: { value: 'review' } })
  out = page(store)
  assert.match(out, /data-support-review/); assert.doesNotMatch(out, /<b>calculus<\/b>/)
  await supportBindings.click['support-edit'](store)
  assert.doesNotMatch(page(store), /data-support-review/)
  await submit(store, form, { submitter: { value: 'review' } })
  assert.deepEqual(await supportBindings.click['support-send'](store), { ok: true })
  out = page(store)
  assert.match(out, /data-support-request=/); assert.match(out, /Waiting for a decision/); assert.match(out, /No time is booked/)
  assert.doesNotMatch(out, /data-support-review/)
  assert.equal(supportRequestsOf(store.getState()).length, 1)
})

test('a request with no type is refused with a message and nothing is sent; sending without review does nothing', async () => {
  const store = demo()
  withForm({ type: null, need: 'x', share: 'on' })
  await supportBindings.submit['support-request'](store, form, { submitter: { value: 'review' } })
  assert.match(page(store), /role="alert"[^>]*>[^]*Choose a kind of support first/)
  assert.equal((await supportBindings.click['support-send'](store)).ok, false)
  assert.equal(supportRequestsOf(store.getState()).length, 0)
})

test('connected: the request goes to the governed appointment path with only the shared fields, and a refusal is shown', async () => {
  const calls = []
  let answer = { status: 202, body: { proposal: { id: 'p1' } } }
  const base = { remote: true, resources: {}, viewState: {}, preferences: { language: 'en-US', locale: 'en-US' } }
  const box = { state: { ...base, viewState: { supportUi: { need: 'Help with calculus', type: 'tutoring', share: true, confirm: true, suggestion: null, errors: {}, notice: null } } } }
  const store = { getState: () => box.state, setViewState: (patch) => { box.state = { ...box.state, viewState: { ...box.state.viewState, ...patch } }; return { ok: true } }, change: async (path, body) => { calls.push([path, body]); return answer } }
  assert.deepEqual(await supportBindings.click['support-send'](store), { ok: true })
  assert.deepEqual(calls, [[ACTION_PATHS.appointment, { payload: { supportType: 'tutoring', shareNeed: true, need: 'Help with calculus' }, goal: 'Request a support appointment' }]])
  assert.equal(ACTION_PATHS.appointment, '/v1/support/appointment')
  box.state = { ...box.state, viewState: { supportUi: { need: 'x', type: 'tutoring', share: false, confirm: true, suggestion: null, errors: {}, notice: null } } }
  answer = { status: 403, body: { error: { code: 'CONSENT_REQUIRED' } } }
  assert.deepEqual(await supportBindings.click['support-send'](store), { ok: false, code: 'CONSENT_REQUIRED' })
  assert.equal(box.state.viewState.supportUi.notice.code, 'CONSENT_REQUIRED')
  assert.equal(box.state.viewState.supportUi.confirm, false, 'the student returns to the form to try again')
})

test('connected: only support requests are listed, from the proposals the platform holds, and unknown statuses read as unknown', () => {
  const proposals = [
    { id: 'a', status: 'awaiting_approval', workUnitIds: ['highered.support.appointment'], createdAt: '2026-12-01T10:00:00Z' },
    { id: 'b', status: 'weird', workUnitIds: ['highered.support.appointment'], createdAt: '2026-12-02T10:00:00Z' },
    { id: 'c', status: 'approved', workUnitIds: ['highered.registration.override'], createdAt: '2026-12-03T10:00:00Z' },
  ]
  const state = { resources: { proposals: { status: 'loaded', data: { proposals } } }, preferences: { language: 'en-US', locale: 'en-US' } }
  assert.deepEqual(supportRequestsOf(state).map((item) => [item.id, item.status]), [['b', 'other'], ['a', 'awaiting_approval']])
})

test('the Support route reads the requests, the case status and the booking reads and no longer lists a generic resource card', () => {
  assert.deepEqual(studentModule.platform.screens['academic-support'].reads.map((read) => read.id), ['proposals', 'highered.support.case-status', 'support-slots', 'support-appointments'])
  assert.equal(studentModule.platform.routes['academic-support'], undefined)
  assert.equal(studentModule.platform.domain.allows(ACTION_PATHS.appointment, 'POST'), true)
})
