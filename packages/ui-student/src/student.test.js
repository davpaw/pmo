import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { STUDENT_READS, governmentAidCardModel, studentModule } from './index.js'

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
    assert.match(html, /<main[^>]* id="main"/, route.id)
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

const answer = (data) => ({ status: 200, body: { data } })
const refusal = (status, code, message = 'Refused.') => ({ status, body: { error: { code, message } } })
const stateOf = (store, unit, response, route) => {
  store.navigate(route)
  store.receiveRead(unit, response)
  return page(store)
}

const SCREENS = [
  { route: 'progress', units: [STUDENT_READS.progress], marker: /% complete/ },
  { route: 'money', units: [STUDENT_READS.balance, STUDENT_READS.aid], marker: /What you owe/ },
  { route: 'requests', units: [STUDENT_READS.requests], marker: /<h1>Your requests<\/h1>/ },
]

test('every read unit the student screens show is declared, with its own label', () => {
  const declared = Object.keys(standalone().meta.reads.student)
  for (const screen of SCREENS) for (const unit of screen.units) assert.ok(declared.includes(unit), unit)
  for (const unit of declared) assert.ok(standalone().meta.reads.student[unit].label.length > 3, unit)
})

test('on the student screens, not loaded and no result are different, worded for the screen, and never show seeded data', () => {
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

test('on the student screens, partial data keeps the screen and warns above it', () => {
  for (const screen of SCREENS) {
    const store = standalone()
    const html = stateOf(store, screen.units[0], answer({ found: true, missing: ['one source'] }), screen.route)
    assert.match(html, /data-read-state="partial"/)
    assert.match(html, /one source/)
    assert.match(html, screen.marker)
  }
})

test('on the student screens, loading, denied, not available and failed each say so and hide seeded data', () => {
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

test('on the student screens, an ended session or step-up keeps the person where they are', () => {
  for (const screen of SCREENS) {
    const unit = screen.units[0]
    for (const [response, kind, status] of [[refusal(401, 'AUTHENTICATION_REQUIRED'), 'expired', 'session-expired'], [refusal(403, 'STEP_UP_REQUIRED'), 'step-up', 'step-up-required']]) {
      const store = standalone()
      store.navigate(screen.route)
      store.receiveRead(unit, response)
      const state = store.getState()
      assert.equal(state.route, screen.route)
      assert.equal(state.role, 'student')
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

test('the Money screen shows posted and next government aid deposits from disbursement data', () => {
  const store = standalone()
  store.navigate('money')
  assert.match(page(store), /Government aid/)
  assert.match(page(store), /Posted to your account/)
  assert.match(page(store), /\$3,100/)

  const model = governmentAidCardModel({ reads: { [STUDENT_READS.aidDisbursement]: { status: 'loaded', data: { found: true, awards: [
    { id: 'A1', name: 'Federal Pell Grant', type: 'Grant', amountCents: 310000, state: 'disbursed', expectedOn: '2026-09-12' },
    { id: 'A2', name: 'Federal Loan', type: 'Loan', amountCents: 420000, state: 'ready', expectedOn: '2026-12-18' },
  ] } } } })
  assert.deepEqual(model, { status: 'scheduled', postedCents: 310000, nextDepositCents: 420000, nextDepositOn: '2026-12-18' })
})

test('the student money screen names the unit that is missing when two are read', () => {
  const store = standalone()
  store.navigate('money')
  store.receiveRead(STUDENT_READS.balance, answer({ found: false, notLoaded: true }))
  store.receiveRead(STUDENT_READS.aid, answer({ found: false }))
  const html = page(store)
  assert.match(html, /Your account balance is not loaded yet/)
  assert.match(html, /It is not a zero balance/)
  assert.match(html, /Your aid summary has nothing to show/)
  assert.match(html, /No aid record is on file for you/)
})

// Step 8.27.20: every student route with a view and no resource list is named here, so none changes by accident.
test('connected shell: routes with a view and no resource list are Preferences, Housing, Degree progress, Money, Support, Registration and Privacy, all drawn by the module', async () => {
  const { studentModule } = await import('./index.js')
  const withoutResources = studentModule.routes.map((route) => route.id).filter((id) => studentModule.views[id] && !studentModule.platform.routes[id]?.length)
  assert.deepEqual(withoutResources, ['housing', 'registration', 'progress', 'money', 'academic-support', 'trust', 'preferences'])
  assert.deepEqual(Object.keys(studentModule.platform.screens), ['preferences', 'progress', 'trust', 'registration', 'money', 'academic-support', 'housing'])
  assert.deepEqual(studentModule.platform.screens.registration.reads.map((read) => read.id), ['highered.registration.schedule'])
  assert.deepEqual(studentModule.platform.screens.trust.reads.map((read) => read.id), ['consent', 'access', 'access-reports'])
})
