import test from 'node:test'
import assert from 'node:assert/strict'
import {
  READ_STATUS, classifyRead, createHost, defineModule, readGate, readWording, renderAppHtml, roleOf,
} from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const UNIT = 'highered.academics.degree-progress'
const OTHER = 'highered.finances.account-balance'
const RETAINED = 'highered.student-aid.disbursement'

const ok = (data) => ({ status: 200, body: { workUnitId: UNIT, data } })
const fail = (status, code, message = 'x') => ({ status, body: { error: { code, message } } })

const screen = defineModule({
  id: 'screen',
  role: roleOf('advisor', 'main'),
  routes: [{ id: 'main', label: 'Main', icon: 'M' }, { id: 'other', label: 'Other', icon: 'O' }],
  reads: {
    [UNIT]: { label: 'your degree progress', notLoaded: 'Progress is waiting for the college’s records.', noResult: 'No record is on file for you.' },
    [OTHER]: { label: 'your balance' },
    [RETAINED]: { label: 'your disbursements', retainData: true },
  },
  views: {
    main: readGate(UNIT, () => '<h1>Seeded progress</h1><textarea id="reason"></textarea>'),
    other: readGate([UNIT, OTHER], () => '<h1>Seeded other</h1>'),
  },
})

const host = () => createHost({ modules: [screen], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('a platform answer is told apart: loaded, partial, not loaded and no result are four states', () => {
  assert.equal(classifyRead(ok({ found: true, courses: [] })).status, READ_STATUS.LOADED)
  assert.deepEqual(classifyRead(ok({ found: true, missing: ['grades', ' '] })), { status: READ_STATUS.PARTIAL, missing: ['grades'] })
  assert.equal(classifyRead(ok({ found: true, partial: true })).status, READ_STATUS.PARTIAL)
  assert.deepEqual(classifyRead(ok({ found: false, notLoaded: true, message: 'Not loaded.' })), { status: READ_STATUS.NOT_LOADED, message: 'Not loaded.' })
  assert.deepEqual(classifyRead(ok({ found: false, message: 'No record.' })), { status: READ_STATUS.NO_RESULT, message: 'No record.' })
  assert.equal(classifyRead(ok({ found: false })).status, READ_STATUS.NO_RESULT, 'found:false alone is a result, not a missing load')
})

test('a refused or failed read is told apart from an empty one', () => {
  assert.equal(classifyRead(fail(401, 'AUTHENTICATION_REQUIRED')).status, READ_STATUS.SESSION_EXPIRED)
  assert.equal(classifyRead(fail(403, 'STEP_UP_REQUIRED')).status, READ_STATUS.STEP_UP_REQUIRED)
  assert.equal(classifyRead(fail(403, 'ROLE_REQUIRED')).status, READ_STATUS.DENIED)
  assert.equal(classifyRead(fail(501, 'NOT_IMPLEMENTED')).status, READ_STATUS.NOT_AVAILABLE)
  assert.equal(classifyRead(fail(500, 'BOOM')).status, READ_STATUS.FAILED)
  for (const unreadable of [undefined, null, 'oops', {}, { status: 0 }, { status: 200.5 }]) assert.equal(classifyRead(unreadable).status, READ_STATUS.FAILED)
})

test('a view with no read recorded draws the data it has, as before', () => {
  assert.match(page(host()), /Seeded progress/)
})

test('not loaded and no result use different words, and a unit can word each for its own screen', () => {
  const store = host()
  store.receiveRead(UNIT, ok({ found: false, notLoaded: true }))
  const notLoaded = page(store)
  assert.match(notLoaded, /data-read-state="not-loaded"/)
  assert.match(notLoaded, /Your degree progress is not loaded yet/)
  assert.match(notLoaded, /Progress is waiting for the college’s records\./)
  assert.doesNotMatch(notLoaded, /Seeded progress/, 'a missing load never shows seeded data as the answer')

  store.receiveRead(UNIT, ok({ found: false, message: 'Server words.' }))
  const noResult = page(store)
  assert.match(noResult, /data-read-state="no-result"/)
  assert.match(noResult, /Your degree progress has nothing to show/)
  assert.match(noResult, /No record is on file for you\./)
  assert.doesNotMatch(noResult, /not loaded yet/)
})

test('a unit with no custom words still says what is missing, and says it is not an answer', () => {
  const store = host()
  store.receiveRead(OTHER, ok({ found: false, notLoaded: true }))
  store.navigate('other')
  assert.match(page(store), /Your balance is not loaded yet/)
  assert.match(page(store), /not an answer/)
})

test('partial data keeps the screen and warns above it, naming what is missing', () => {
  const store = host()
  store.receiveRead(UNIT, ok({ found: true, missing: ['transfer credit'] }))
  const html = page(store)
  assert.match(html, /data-read-state="partial"/)
  assert.match(html, /transfer credit/)
  assert.match(html, /Seeded progress/)
  assert.ok(html.indexOf('data-read-state="partial"') < html.indexOf('Seeded progress'))
})

test('a loaded read shows the screen with no notice', () => {
  const store = host()
  store.receiveRead(UNIT, ok({ found: true }))
  assert.doesNotMatch(page(store), /data-read-state/)
  assert.match(page(store), /Seeded progress/)
})

test('a loading read shows that it is loading, not an empty screen', () => {
  const store = host()
  assert.equal(store.requestRead(UNIT).ok, true)
  assert.match(page(store), /Loading your degree progress/)
  assert.doesNotMatch(page(store), /Seeded progress/)
})

test('denied, not available and failed each say so', () => {
  const store = host()
  store.receiveRead(UNIT, fail(403, 'ROLE_REQUIRED', 'Your role does not permit this.'))
  assert.match(page(store), /You cannot open your degree progress/)
  store.receiveRead(UNIT, fail(501, 'NOT_IMPLEMENTED'))
  assert.match(page(store), /not available yet/)
  store.receiveRead(UNIT, fail(502, 'BAD_GATEWAY'))
  assert.match(page(store), /could not be read/)
  assert.match(page(store), /not an answer about you/)
})

test('every state has its own title', () => {
  const unit = { label: 'a thing' }
  const states = Object.values(READ_STATUS).filter((status) => status !== READ_STATUS.LOADED)
  const titles = states.map((status) => readWording(unit, { status, missing: [] }).title)
  assert.equal(new Set(titles).size, states.length)
  assert.equal(readWording(unit, { status: READ_STATUS.LOADED }), null)
})

test('an ended session keeps the person on the screen, the drawer and the reason they were writing', () => {
  const store = host()
  store.navigate('other')
  store.openDrawer('anything')
  const before = store.getState()
  assert.equal(store.receiveRead(UNIT, fail(401, 'AUTHENTICATION_REQUIRED')).status, READ_STATUS.SESSION_EXPIRED)
  const after = store.getState()
  assert.equal(after.route, 'other')
  assert.deepEqual(after.drawer, before.drawer)
  assert.deepEqual(after.session.place, { role: 'advisor', route: 'other' })
  assert.equal(after.session.kind, 'expired')
  const html = page(store)
  assert.match(html, /data-session="expired"/)
  assert.match(html, /You stay on Other/)
  assert.match(html, /data-action="resume-session"/)
  assert.match(html, /needs you to sign in again/)
})

test('a step-up prompt keeps the place too, and an ended session outranks it', () => {
  const store = host()
  store.receiveRead(UNIT, fail(403, 'STEP_UP_REQUIRED'))
  assert.equal(store.getState().route, 'main')
  assert.equal(store.getState().session.kind, 'step-up')
  assert.match(page(store), /second confirmation/)
  assert.match(page(store), /I have confirmed/)
  store.receiveRead(OTHER, fail(401, 'AUTHENTICATION_REQUIRED'))
  assert.equal(store.getState().session.kind, 'expired')
  store.receiveRead(UNIT, fail(403, 'STEP_UP_REQUIRED'))
  assert.equal(store.getState().session.kind, 'expired', 'a later step-up does not hide the ended session')
})

test('resuming clears the banner, and sends back only the reads the interruption stopped', () => {
  const store = host()
  store.receiveRead(OTHER, ok({ found: true }))
  store.receiveRead(UNIT, fail(401, 'AUTHENTICATION_REQUIRED'))
  const result = store.resumeSession()
  assert.deepEqual(result, { ok: true, retry: [UNIT] })
  assert.equal(store.getState().session, null)
  assert.equal(store.getState().reads[UNIT].status, READ_STATUS.LOADING)
  assert.equal(store.getState().reads[OTHER].status, READ_STATUS.LOADED)
  assert.doesNotMatch(page(store), /data-session/)
  assert.deepEqual(store.resumeSession(), { ok: false, code: 'NOT_READY' })
})

test('a notice from the server is escaped and cut short, and the kernel keeps states, not records', () => {
  const store = host()
  store.receiveRead(UNIT, fail(403, 'ROLE_REQUIRED', `<img src=x onerror=alert(1)>${'a'.repeat(1000)}`))
  assert.doesNotMatch(page(store), /<img src=x/)
  assert.ok(store.getState().reads[UNIT].message.length <= 300)
  store.receiveRead(UNIT, ok({ found: true, ssn: '123-45-6789', rows: [1, 2] }))
  assert.deepEqual(Object.keys(store.getState().reads[UNIT]).sort(), ['at', 'status'])
})

test('an unknown read unit is refused, and reset clears reads and the session', () => {
  const store = host()
  assert.deepEqual(store.receiveRead('nope', ok({ found: true })), { ok: false, code: 'UNKNOWN_READ' })
  assert.deepEqual(store.requestRead('nope'), { ok: false, code: 'UNKNOWN_READ' })
  store.receiveRead(UNIT, fail(401, 'AUTHENTICATION_REQUIRED'))
  store.reset()
  assert.deepEqual(store.getState().reads, {})
  assert.equal(store.getState().session, null)
})

test('a module must label every unit it reads', () => {
  assert.throws(() => defineModule({
    id: 'x', role: roleOf('advisor', 'a'), routes: [{ id: 'a', label: 'A', icon: '' }], views: { a: () => '' }, reads: { [UNIT]: {} },
  }), /gives it no label/)
})

test('only a read unit that declares retainData keeps its loaded payload', () => {
  const store = host()
  store.receiveRead(UNIT, ok({ found: true, ssn: '123-45-6789' }))
  assert.equal(Object.hasOwn(store.getState().reads[UNIT], 'data'), false)
  store.receiveRead(RETAINED, ok({ found: true, awards: [{ id: 'A1', amountCents: 310000 }] }))
  assert.deepEqual(store.getState().reads[RETAINED].data, { found: true, awards: [{ id: 'A1', amountCents: 310000 }] })
})
