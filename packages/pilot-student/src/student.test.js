import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { studentModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [studentModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the student module runs alone as its only role', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'student')
  assert.equal(store.getState().route, 'home')
  assert.deepEqual(Object.keys(store.meta.routes), ['student'])
  assert.doesNotMatch(page(store), /id="role-select"/)
})

test('every route renders and the rail lists them all', () => {
  const store = standalone()
  for (const route of store.meta.routes.student) {
    store.navigate(route.id)
    const html = page(store)
    assert.match(html, /<main id="main"/, route.id)
    assert.match(html, new RegExp(`data-route="${route.id}"`), route.id)
  }
})

test('a program change becomes a request for the advisor and is recorded', () => {
  const store = standalone()
  const before = store.getState().ledger.length
  const result = store.ask('Switch me to computer science and graduate by May 2029')
  const state = store.getState()
  assert.equal(result.ok, true)
  assert.equal(state.answer.kind, 'proposal')
  const mine = state.proposals.filter((p) => p.subjectIsYou && p.kind === 'program-change')
  assert.equal(mine.length, 1)
  assert.equal(mine[0].approverRole, 'advisor')
  assert.equal(state.ledger.length, before + 1)
  assert.equal(verifyLedger(state.ledger).ok, true)
  assert.match(page(store), /View request/)
})

test('asking twice does not create a second request', () => {
  const store = standalone()
  store.ask('Switch me to computer science')
  store.ask('Switch me to computer science')
  assert.equal(store.getState().proposals.filter((p) => p.subjectIsYou && p.kind === 'program-change').length, 1)
})

test('a question that needs a permission is blocked until the student allows it', () => {
  const store = standalone()
  assert.equal(store.getState().consent['ai-context:financial'], false)
  const blocked = store.ask('What do I owe?')
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'CONSENT_REQUIRED')
  assert.match(page(store), /Turn on Financial and ask again/)
  store.toggleConsent('ai-context:financial')
  const allowed = store.ask('What do I owe?')
  assert.equal(allowed.ok, true)
  assert.equal(store.getState().answer.kind, 'info')
  assert.deepEqual(store.getState().lastAI.sent.length > 0, true)
})

test('with guidance off the assistant gives a generic answer and says why', () => {
  const store = standalone()
  store.toggleConsent('ai-context:guidance')
  store.ask('What should I do next?')
  const { answer, lastAI } = store.getState()
  assert.equal(answer.kind, 'generic')
  assert.match(answer.note, /Not personalised/)
  assert.deepEqual(lastAI.sent, [])
})

test('the next move follows the student: request, schedule, then money', () => {
  const store = standalone()
  assert.match(page(store), /Choose your Fall schedule/)
  store.ask('Switch me to computer science')
  store.dismissAnswer()
  store.navigate('home')
  assert.match(page(store), /Your request is with/)
  store.chooseOption('A')
  store.withdrawRequest(store.getState().proposals.find((p) => p.subjectIsYou && p.status === 'pending').id)
  store.navigate('home')
  assert.match(page(store), /Check what you owe/)
})

test('choosing an unknown schedule option is refused', () => {
  const store = standalone()
  assert.equal(store.chooseOption('Z').code, 'UNKNOWN_OPTION')
  assert.equal(store.getState().selectedOption, null)
})

test('the student cannot act on staff screens or actions', () => {
  const store = standalone()
  assert.equal(store.navigate('inbox').ok, false)
  assert.equal(store.can('ledger.verify'), false)
  assert.equal(store.verifyLedger?.().ok ?? false, false)
})

test('reset keeps the theme and restores fresh student state', () => {
  const store = standalone()
  store.setTheme('midnight')
  store.chooseOption('A')
  store.reset()
  assert.equal(store.getState().theme, 'midnight')
  assert.equal(store.getState().selectedOption, null)
})
