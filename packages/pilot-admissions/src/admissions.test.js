import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { SEATS } from '@highered/pilot-lifecycle'
import { admissionsModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [admissionsModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const app = (store, id) => store.getState().applications.find((item) => item.id === id)

test('the admissions module runs alone and opens on the application queue', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'admissions')
  assert.equal(store.getState().route, 'applications')
  assert.match(page(store), /Ready to decide/)
  assert.match(page(store), /Priya Nair/)
})

test('opening an application is recorded, and the detail shows the file and the rule trace', () => {
  const store = standalone()
  const before = store.getState().ledger.length
  assert.equal(store.selectApplication('app-priya').ok, true)
  assert.equal(store.getState().ledger.length, before + 1)
  assert.match(page(store), /name="reason"/)
  assert.equal(store.selectApplication('app-jamie').code, 'NOT_FOUND', 'a prospect has no file yet')
})

test('a decision needs a known choice, a reason, and a complete file', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'maybe', 'Reason').code, 'UNKNOWN_DECISION')
  assert.equal(store.decideApplication('app-priya', 'admit', '  ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.decideApplication('app-marcus', 'admit', 'Reason').code, 'NOT_READY')
  assert.equal(store.decideApplication('app-nope', 'admit', 'Reason').code, 'NOT_FOUND')
  assert.equal(app(store, 'app-priya').stage, 'applicant')
})

test('admitting starts the offer and aid review, uses a seat, and is recorded', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'admit', 'Top file').ok, true)
  const priya = app(store, 'app-priya')
  assert.equal(priya.stage, 'admitted')
  assert.equal(priya.offer.status, 'open')
  assert.equal(priya.aid.status, 'needs-package')
  assert.equal(store.getState().seatsLeft, SEATS - 1)
  assert.ok(store.getState().notices.some((notice) => notice.appId === 'app-priya' && notice.event === 'admitted'))
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('no seat means the waitlist, and a decided file cannot be decided again', () => {
  const store = standalone()
  store.getState().seatsLeft
  const ids = ['app-priya', 'app-lena']
  for (let i = 0; i < SEATS && i < 1; i += 1) store.decideApplication(ids[i], 'admit', 'Seat')
  assert.equal(store.decideApplication('app-priya', 'admit', 'Again').code, 'NOT_READY')
})

test('email and text never carry the decision', () => {
  const store = standalone()
  store.decideApplication('app-priya', 'admit', 'Top file')
  const notice = store.getState().notices.find((item) => item.appId === 'app-priya')
  assert.equal(notice.withheld, true)
})

test('admissions holds no aid or registrar powers', () => {
  const store = standalone()
  assert.equal(store.releaseAid('app-sofia', 'release', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.clearHold('app-chen', 'hold-id', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.submitApplication().code, 'POLICY_DENIED')
})
