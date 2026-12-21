import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { REGISTRAR_READS, registrarModule } from './index.js'
import { toHtml } from '@highered/shared-ui'
import { renderRecordCorrections } from './correction-view.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [registrarModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the registrar module runs alone with seven screens and opens on decisions', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'registrar')
  assert.equal(store.getState().route, 'inbox')
  assert.deepEqual(store.meta.routes.registrar.map((route) => route.id), ['inbox', 'studio', 'enrollment', 'questions', 'record-corrections', 'publication-gate', 'scenario-gate'])
  for (const route of ['inbox', 'studio', 'enrollment', 'publication-gate', 'scenario-gate']) {
    store.navigate(route)
    assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), route)
  }
})

test('the registrar connected mode declares API resources for every registrar screen', () => {
  const routes = registrarModule.platform.routes
  for (const route of ['inbox', 'studio', 'enrollment', 'record-corrections', 'publication-gate', 'scenario-gate']) {
    assert.ok(Array.isArray(routes[route]), route)
    assert.ok(routes[route].length > 0, route)
    for (const resource of routes[route]) assert.equal(typeof resource.path, 'string', `${route}:${resource.id}`)
  }
})

test('the enrollment page lists the hold and a form to clear it', () => {
  const store = standalone()
  store.navigate('enrollment')
  assert.match(page(store), /Identity document not verified/)
  assert.doesNotMatch(page(store), /data-form="clear-hold"/, 'the form is on screen only after Clear hold')
  store.setEnrollmentUi({ ...store.getState().enrollmentUi, open: 'app-chen' })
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

const answer = (data) => ({ status: 200, body: { data } })
const refusal = (status, code, message = 'Refused.') => ({ status, body: { error: { code, message } } })
const stateOf = (store, unit, response, route) => {
  store.navigate(route)
  store.receiveRead(unit, response)
  return page(store)
}

const SCREENS = [
  { route: 'inbox', units: [REGISTRAR_READS.queue], marker: /data-decisions-screen/ },
  { route: 'enrollment', units: [REGISTRAR_READS.pipeline], marker: /Identity document not verified/ },
]

test('every read unit the registrar screens show is declared, with its own label', () => {
  const declared = Object.keys(standalone().meta.reads.registrar)
  for (const screen of SCREENS) for (const unit of screen.units) assert.ok(declared.includes(unit), unit)
  for (const unit of declared) assert.ok(standalone().meta.reads.registrar[unit].label.length > 3, unit)
})

test('on the registrar screens, not loaded and no result are different, worded for the screen, and never show seeded data', () => {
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

test('on the registrar screens, partial data keeps the screen and warns above it', () => {
  for (const screen of SCREENS) {
    const store = standalone()
    const html = stateOf(store, screen.units[0], answer({ found: true, missing: ['one source'] }), screen.route)
    assert.match(html, /data-read-state="partial"/)
    assert.match(html, /one source/)
    assert.match(html, screen.marker)
  }
})

test('on the registrar screens, loading, denied, not available and failed each say so and hide seeded data', () => {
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

test('on the registrar screens, an ended session or step-up keeps the person where they are', () => {
  for (const screen of SCREENS) {
    const unit = screen.units[0]
    for (const [response, kind, status] of [[refusal(401, 'AUTHENTICATION_REQUIRED'), 'expired', 'session-expired'], [refusal(403, 'STEP_UP_REQUIRED'), 'step-up', 'step-up-required']]) {
      const store = standalone()
      store.navigate(screen.route)
      store.receiveRead(unit, response)
      const state = store.getState()
      assert.equal(state.route, screen.route)
      assert.equal(state.role, 'registrar')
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

test('the local corrections view has no button without a bound action or form', () => {
  const out = toHtml(renderRecordCorrections())
  const buttons = out.match(/<button\b[^>]*>/g) || []
  assert.equal(buttons.filter(b => !/data-action=|data-form=|type="submit"/.test(b)).length, 0)
  assert.match(out, /connected workspace/)
})
