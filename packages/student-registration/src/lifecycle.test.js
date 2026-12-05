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
import { createRegistrationLifecycleOwner } from './lifecycle.js'
test('hold clearance belongs to the subject and requires the observed revision and evidence', () => {
  const owner = createRegistrationLifecycleOwner({ createStore: fixtureStore({ holds: [{ id: 'h1', studentId: 'a', blocksRegistration: true }] }) })
  const row = owner.holdsFor('a')[0]
  assert.throws(() => call(owner, 'highered.registration.hold-clearance', 'b', { holdId: 'h1', expectedRevision: row.revision, evidenceRef: 'office-review' }), /HOLD_NOT_FOUND/)
  call(owner, 'highered.registration.hold-clearance', 'a', { holdId: 'h1', expectedRevision: row.revision, evidenceRef: 'office-review' })
  assert.equal(owner.holdsFor('a')[0].blocksRegistration, false)
  assert.throws(() => call(owner, 'highered.registration.hold-clearance', 'a', { holdId: 'h1', expectedRevision: row.revision, evidenceRef: 'office-review' }), /STALE_LIFECYCLE_RECORD/)
  assert.equal(owner.holdsFor('a')[0].clearanceEvidenceRef, undefined)
})
