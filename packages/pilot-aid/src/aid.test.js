import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { aidModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [aidModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const app = (store, id) => store.getState().applications.find((item) => item.id === id)

test('the aid module runs alone and opens on the aid queue', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'aid')
  assert.equal(store.getState().route, 'aid')
  assert.match(page(store), /To package/)
  assert.match(page(store), /Sofia Alvarez/)
})

test('only applicants with an aid case can be opened', () => {
  const store = standalone()
  assert.equal(store.selectApplication('app-priya').code, 'NOT_FOUND')
  assert.equal(store.selectApplication('app-sofia').ok, true)
  assert.match(page(store), /name="note"/)
})

test('a release needs a person, a known choice and a reason', () => {
  const store = standalone()
  assert.equal(store.releaseAid('app-sofia', 'maybe', 'Fine').code, 'UNKNOWN_DECISION')
  assert.equal(store.releaseAid('app-sofia', 'release', ' ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.releaseAid('app-priya', 'release', 'Fine').code, 'NOT_FOUND')
  assert.equal(app(store, 'app-sofia').aid.status, 'needs-package')
})

test('held aid sends nothing; released aid appears in the account only', () => {
  const store = standalone()
  const before = store.getState().notices.length
  assert.equal(store.releaseAid('app-sofia', 'hold', 'Verify income documents').ok, true)
  assert.equal(app(store, 'app-sofia').aid.status, 'on-hold')
  assert.equal(store.getState().notices.length, before)
  assert.equal(store.releaseAid('app-sofia', 'release', 'Documents verified').ok, true)
  assert.equal(app(store, 'app-sofia').aid.status, 'offered')
  const notice = store.getState().notices.find((item) => item.appId === 'app-sofia')
  assert.equal(notice.withheld, true)
  assert.equal(store.releaseAid('app-sofia', 'release', 'Again').code, 'NOT_READY')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('aid holds no admissions or registrar powers', () => {
  const store = standalone()
  assert.equal(store.decideApplication('app-priya', 'admit', 'Fine').code, 'POLICY_DENIED')
  assert.equal(store.clearHold('app-chen', 'hold-id', 'Fine').code, 'POLICY_DENIED')
})
