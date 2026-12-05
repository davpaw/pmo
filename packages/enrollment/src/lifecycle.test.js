import test from 'node:test'
import assert from 'node:assert/strict'
const fixtureStore = initial => {
  let tables = structuredClone(initial)
  return () => ({ tables: () => structuredClone(tables), revision: value => JSON.stringify(value), execute(call, decide) {
    const result = decide({ tables: structuredClone(tables), payload: call.step.payload, subject: call.subject, actor: { id: 'office' }, at: '2026-11-27T12:00:00Z' })
    tables = { ...tables, ...result.tables }
    return result.result
  } })
}
const call = (owner, unit, subject, payload) => owner.actionHandlers[unit]({ subject, step: { payload } })
import { createEnrollmentLifecycleOwner } from './lifecycle.js'
test('offers require an admitted application; stale responses fail and deposits remain preparations', () => {
  const application = { id: 'app', prospectId: 'a', decision: 'admit' }
  const owner = createEnrollmentLifecycleOwner({ createStore: fixtureStore({ applications: [application] }) })
  const read = () => owner.readHandlers['highered.enrollment.offer']({ subject: 'a' })
  call(owner, 'highered.enrollment.offer-strategy', 'a', { expectedRevision: read().revision, deadline: '2030-01-01', depositCents: 5000 })
  const first = read()
  call(owner, 'highered.enrollment.acceptance', 'a', { expectedRevision: first.revision, decision: 'accept' })
  assert.throws(() => call(owner, 'highered.enrollment.acceptance', 'a', { expectedRevision: first.revision, decision: 'decline' }), /STALE_LIFECYCLE_RECORD/)
  call(owner, 'highered.enrollment.deposit', 'a', { expectedRevision: read().revision, evidenceRef: 'deposit-preparation' })
  assert.equal(read().deposit.status, 'prepared')
  assert.equal(read().status, 'accepted')
  assert.equal(owner.readHandlers['highered.enrollment.offer']({ subject: 'b' }).found, false)
})
