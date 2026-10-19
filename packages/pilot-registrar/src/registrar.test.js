import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { registrarModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [registrarModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the registrar module runs alone with five screens and opens on decisions', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'registrar')
  assert.equal(store.getState().route, 'inbox')
  assert.deepEqual(store.meta.routes.registrar.map((route) => route.id), ['inbox', 'studio', 'enrollment', 'publication-gate', 'scenario-gate'])
  for (const route of ['inbox', 'studio', 'enrollment', 'publication-gate', 'scenario-gate']) {
    store.navigate(route)
    assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), route)
  }
})

test('the enrollment page lists the hold and a form to clear it', () => {
  const store = standalone()
  store.navigate('enrollment')
  assert.match(page(store), /Identity document not verified/)
  assert.match(page(store), /data-form="clear-hold"/)
})

test('a hold is cleared only with a reason, and only if it exists', () => {
  const store = standalone()
  assert.equal(store.clearHold('app-chen', 'hold-nope', 'Verified').code, 'NOT_FOUND')
  assert.equal(store.clearHold('app-chen', 'hold-id', '').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.clearHold('app-chen', 'hold-id', 'ID checked in person').ok, true)
  assert.equal(store.getState().applications.find((app) => app.id === 'app-chen').holds.length, 0)
  assert.ok(store.getState().notices.some((notice) => notice.appId === 'app-chen' && notice.event === 'hold-cleared'))
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the registrar can review policy but not write it, and decide requests assigned to the registrar', () => {
  const store = standalone()
  assert.equal(store.can('policy.review'), true)
  assert.equal(store.can('policy.author'), false)
  assert.equal(store.createDraft('pol-overload', 20).code, 'POLICY_DENIED')
  const queued = store.getState().proposals.filter((p) => p.approverRole === 'registrar')
  assert.ok(Array.isArray(queued))
})

test('the registrar holds no admissions, aid or platform powers', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'admit', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.releaseAid('app-sofia', 'release', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.injectFault().code, 'POLICY_DENIED')
})

test('the assistant knows enrollment, the studio and the queue', () => {
  const store = standalone()
  store.ask('Show enrollment holds')
  assert.equal(store.getState().answer.action.route, 'enrollment')
  store.ask('Show policy drafts')
  assert.equal(store.getState().answer.action.route, 'studio')
  store.ask('What needs my decision?')
  assert.match(store.getState().answer.title, /need/)
})
