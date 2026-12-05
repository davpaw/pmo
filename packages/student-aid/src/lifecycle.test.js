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
import { createAidLifecycleOwner } from './lifecycle.js'
test('package release and response preserve award money and reject stale or foreign package changes', () => {
  const owner = createAidLifecycleOwner({ createStore: fixtureStore({ aidAwards: [{ id: 'a1', studentId: 'a', aidYear: '2026-27', type: 'Grant', amountCents: 12345, status: 'held' }] }) })
  const first = owner.read('a')
  assert.throws(() => call(owner, 'highered.student-aid.package-response', 'a', { expectedRevision: first.revision, aidYear: '2026-27', decision: 'accept' }), /AID_PACKAGE_NOT_OPEN/)
  call(owner, 'highered.student-aid.package-release', 'a', { expectedRevision: first.revision, aidYear: '2026-27', decision: 'release', evidenceRef: 'office-review' })
  assert.throws(() => call(owner, 'highered.student-aid.package-response', 'a', { expectedRevision: first.revision, aidYear: '2026-27', decision: 'accept' }), /STALE_LIFECYCLE_RECORD/)
  call(owner, 'highered.student-aid.package-response', 'a', { expectedRevision: owner.read('a').revision, aidYear: '2026-27', decision: 'accept' })
  assert.equal(owner.read('a').awards[0].status, 'accepted')
  assert.equal(owner.read('a').awards[0].amountCents, 12345)
  assert.throws(() => call(owner, 'highered.student-aid.package-release', 'b', { expectedRevision: first.revision, aidYear: '2026-27', decision: 'hold', evidenceRef: 'office-review' }), /AID_SOURCE_NOT_LOADED/)
})
