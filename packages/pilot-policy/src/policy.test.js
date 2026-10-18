import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { policyModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [policyModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the policy module runs alone and opens on the studio', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'policy')
  assert.equal(store.getState().route, 'studio')
  assert.equal(store.can('policy.author'), true)
  assert.equal(store.can('policy.review'), false)
  assert.match(page(store), /Policy studio/)
})

test('the author can draft and simulate, and the ledger records the draft', () => {
  const store = standalone()
  const before = store.getState().ledger.length
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.getState().ledger.length, before + 1)
  assert.equal(store.simulateDraft(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'simulated')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('bad values and duplicate drafts are refused with a reason', () => {
  const store = standalone()
  assert.equal(store.createDraft('pol-overload', 99).code, 'OUT_OF_RANGE')
  assert.equal(store.createDraft('pol-overload', 18).code, 'NO_CHANGE')
  assert.equal(store.createDraft('pol-overload', 20).ok, true)
  assert.equal(store.createDraft('pol-overload', 21).code, 'DRAFT_EXISTS')
  assert.equal(store.createDraft('missing', 1).code, 'NOT_FOUND')
})

test('a draft cannot be submitted until it has been simulated', () => {
  const store = standalone()
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.submitDraft(id).code, 'NOT_SIMULATED')
  store.simulateDraft(id)
  assert.equal(store.submitDraft(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'in-review')
})

test('the author cannot review or publish their own change alone', () => {
  const store = standalone()
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id)
  store.submitDraft(id)
  assert.equal(store.reviewDraft(id, 'approve', 'Looks fine').code, 'SEPARATION_OF_DUTIES')
  assert.equal(store.publishDraft(id).ok, false)
})

test('the policy author has no platform powers and asks only about policy', () => {
  const store = standalone()
  assert.equal(store.injectFault().code, 'POLICY_DENIED')
  assert.equal(store.can('ledger.verify'), false)
  store.ask('Show policy drafts')
  assert.equal(store.getState().answer.action.route, 'studio')
  store.ask('Is the platform healthy?')
  assert.equal(store.getState().answer.title, 'Try asking for a screen')
})

