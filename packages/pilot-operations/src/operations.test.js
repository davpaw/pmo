import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { campusDashboard, operationsModule, serviceHealth } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [operationsModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the operations module runs alone, as the admin role, on the health screen', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'admin')
  assert.equal(store.getState().route, 'ops')
  assert.deepEqual(store.meta.routes.admin.map((route) => route.id), ['ops', 'studio'])
  assert.match(page(store), /Operations/)
})

test('a fault breaks the chain, pauses writes, and recovery needs a reason', () => {
  const store = standalone()
  assert.equal(store.injectFault().ok, true)
  assert.equal(store.getState().platform.mode, 'degraded')
  assert.equal(verifyLedger(store.getState().ledger).ok, false)
  assert.match(page(store), /paused/i)
  assert.equal(store.injectFault().code, 'NOT_READY')
  assert.equal(store.recover('').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.recover('Restored from the nightly backup').ok, true)
  assert.equal(store.getState().platform.mode, 'normal')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'platform.recovered')
})

test('while paused, policy review is blocked too', () => {
  const store = standalone()
  store.injectFault()
  assert.equal(store.reviewDraft('draft-x', 'approve', 'fine').ok, false)
})

test('recovering when nothing is wrong is refused', () => {
  const store = standalone()
  assert.equal(store.recover('no reason needed').code, 'NOT_READY')
})

test('service health reflects the degraded mode', () => {
  assert.equal(serviceHealth('normal').every((service) => service.status === 'up'), true)
  const degraded = serviceHealth('degraded')
  assert.equal(degraded.find((service) => service.id === 'ledger').status, 'failed')
  assert.equal(degraded.find((service) => service.id === 'proposals').status, 'read-only')
})

test('Operations can review policy but cannot author it', () => {
  const store = standalone()
  assert.equal(store.can('policy.review'), true)
  assert.equal(store.can('policy.author'), false)
  assert.equal(store.createDraft('pol-overload', 20).code, 'POLICY_DENIED')
})

test('the operations screen shows campus space, with the exceptions that need attention', () => {
  const html = page(standalone())
  assert.match(html, /Campus space/)
  assert.match(html, /Gamma Hall is closed/)
  assert.match(html, /Second floor rooms unavailable/)
  assert.match(html, /Buildings not fully open/)
})

test('the campus dashboard puts the closed building, the double booking and the late repair first', () => {
  const board = campusDashboard()
  assert.deepEqual(board.exceptions.map((item) => item.kind).slice(0, 3), ['building-closed', 'double-booked', 'maintenance-overdue'])
  assert.deepEqual(board.notRecorded, [])
  assert.equal(board.kpis.roomsInUse, 2, 'AH-101 and BH-201 have a class from 10:00 to 11:00')
})
