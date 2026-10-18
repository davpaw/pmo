import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { advisorModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [advisorModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const waiting = (store) => store.getState().proposals.filter((p) => p.status === 'pending' && p.approverRole === 'advisor')

test('the advisor module runs alone and opens on the decision inbox', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'advisor')
  assert.equal(store.getState().route, 'inbox')
  assert.deepEqual(store.meta.routes.advisor.map((route) => route.id), ['inbox'])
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
