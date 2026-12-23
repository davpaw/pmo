import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { ADVISOR_READS, advisorModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [advisorModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const waiting = (store) => store.getState().proposals.filter((p) => p.status === 'pending' && p.approverRole === 'advisor')

test('the advisor module runs alone and opens on the decision inbox', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'advisor')
  assert.equal(store.getState().route, 'inbox')
  assert.deepEqual(store.meta.routes.advisor.map((route) => route.id), ['inbox', 'browse', 'compare'])
  assert.doesNotMatch(page(store), /id="role-select"/)
  assert.match(page(store), /Decisions/)
})

test('the assistant reports how many requests wait and offers the inbox', () => {
  const store = standalone()
  store.ask('What needs my decision?')
  const { answer } = store.getState()
  assert.equal(answer.title.startsWith(String(waiting(store).length)), true)
  assert.equal(answer.action.route, 'inbox')
})

test('a question about another role gets a hint, not a leak', () => {
  const store = standalone()
  store.ask('Verify the ledger')
  assert.equal(store.getState().answer.title, 'Try asking for a screen')
})

test('a decision needs a reason, is recorded, and cannot be made twice', () => {
  const store = standalone()
  const [target] = waiting(store)
  store.selectProposal(target.id)
  assert.equal(store.decide(target.id, 'approve', '').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.getState().proposals.find((p) => p.id === target.id).status, 'pending')
  const before = store.getState().ledger.length
  assert.equal(store.decide(target.id, 'approve', 'Meets the credit rule').ok, true)
  const after = store.getState()
  assert.equal(after.proposals.find((p) => p.id === target.id).status, 'approved')
  assert.equal(after.ledger.length, before + 1)
  assert.equal(verifyLedger(after.ledger).ok, true)
  assert.equal(store.decide(target.id, 'approve', 'Again').code, 'NOT_PENDING')
})

test('only the approver for a request can open or decide it', () => {
  const store = standalone()
  const other = store.getState().proposals.find((p) => p.approverRole !== 'advisor')
  if (other) assert.equal(store.decide(other.id, 'approve', 'Not mine').code, 'POLICY_DENIED')
  assert.equal(store.selectProposal('missing').code, 'NOT_FOUND')
})

test('the advisor holds no platform or policy powers', () => {
  const store = standalone()
  assert.equal(store.can('ledger.verify'), false)
  assert.equal(store.can('platform.inject-fault'), false)
  assert.equal(store.injectFault().code, 'POLICY_DENIED')
  assert.equal(store.createDraft, undefined)
})

test('the inbox renders with and without an open request', () => {
  const store = standalone()
  assert.match(page(store), /data-action="select-proposal"/)
  store.selectProposal(waiting(store)[0].id)
  assert.match(page(store), /name="reason"/)
})

const answer = (data) => ({ status: 200, body: { data } })
const refusal = (status, code, message = 'Refused.') => ({ status, body: { error: { code, message } } })
const stateOf = (store, unit, response, route) => {
  store.navigate(route)
  store.receiveRead(unit, response)
  return page(store)
}

const SCREENS = [
  { route: 'inbox', units: [ADVISOR_READS.queue], marker: /queue-item/ },
]

test('every read unit the advisor screens show is declared, with its own label', () => {
  const declared = Object.keys(standalone().meta.reads.advisor)
  for (const screen of SCREENS) for (const unit of screen.units) assert.ok(declared.includes(unit), unit)
  for (const unit of declared) assert.ok(standalone().meta.reads.advisor[unit].label.length > 3, unit)
})

test('on the advisor screens, not loaded and no result are different, worded for the screen, and never show seeded data', () => {
  for (const screen of SCREENS) for (const unit of screen.units) {
    const store = standalone()
    assert.match((store.navigate(screen.route), page(store)), screen.marker, `${screen.route} shows its data when nothing was read`)
    const notLoaded = stateOf(store, unit, answer({ found: false, notLoaded: true }), screen.route)
    assert.match(notLoaded, /data-read-state="not-loaded"/, unit)
    assert.match(notLoaded, new RegExp(`data-read-unit="${unit.replaceAll('.', '\\.')}"`), unit)
    assert.doesNotMatch(notLoaded, screen.marker, `${unit} not loaded must not show seeded data`)
    const noResult = stateOf(store, unit, answer({ found: false }), screen.route)
    assert.match(noResult, /data-read-state="no-result"/, unit)
    assert.doesNotMatch(noResult, /not loaded yet/, unit)
    assert.doesNotMatch(noResult, screen.marker, unit)
    assert.notEqual(notLoaded, noResult, unit)
  }
})

test('on the advisor screens, partial data keeps the screen and warns above it', () => {
  for (const screen of SCREENS) {
    const store = standalone()
    const html = stateOf(store, screen.units[0], answer({ found: true, missing: ['one source'] }), screen.route)
    assert.match(html, /data-read-state="partial"/)
    assert.match(html, /one source/)
    assert.match(html, screen.marker)
  }
})

test('on the advisor screens, loading, denied, not available and failed each say so and hide seeded data', () => {
  for (const screen of SCREENS) {
    const unit = screen.units[0]
    const store = standalone()
    store.navigate(screen.route)
    store.requestRead(unit)
    assert.match(page(store), /data-read-state="loading"/)
    for (const [response, state] of [[refusal(403, 'ROLE_REQUIRED'), 'denied'], [refusal(501, 'NOT_IMPLEMENTED'), 'not-available'], [refusal(500, 'BOOM'), 'failed']]) {
      const html = stateOf(store, unit, response, screen.route)
      assert.match(html, new RegExp(`data-read-state="${state}"`))
      assert.doesNotMatch(html, screen.marker)
    }
  }
})

test('on the advisor screens, an ended session or step-up keeps the person where they are', () => {
  for (const screen of SCREENS) {
    const unit = screen.units[0]
    for (const [response, kind, status] of [[refusal(401, 'AUTHENTICATION_REQUIRED'), 'expired', 'session-expired'], [refusal(403, 'STEP_UP_REQUIRED'), 'step-up', 'step-up-required']]) {
      const store = standalone()
      store.navigate(screen.route)
      store.receiveRead(unit, response)
      const state = store.getState()
      assert.equal(state.route, screen.route)
      assert.equal(state.role, 'advisor')
      assert.equal(state.session.kind, kind)
      const html = page(store)
      assert.match(html, new RegExp(`data-session="${kind}"`))
      assert.match(html, new RegExp(`data-read-state="${status}"`))
      assert.match(html, /aria-current="page"/)
      const result = store.resumeSession()
      assert.deepEqual(result.retry, [unit])
      assert.equal(store.getState().route, screen.route)
      assert.equal(store.getState().session, null)
    }
  }
})
