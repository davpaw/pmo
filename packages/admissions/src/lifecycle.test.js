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
import { createAdmissionsLifecycleOwner } from './lifecycle.js'
test('application and decision records require published terms and the observed revision', () => {
  const owner = createAdmissionsLifecycleOwner({ createStore: fixtureStore({ terms: [{ term_code: 'F26' }] }) })
  const initial = { expectedRevision: 'absent', term: 'F26', intendedMajor: 'CS', evidenceRef: 'application-evidence' }
  assert.throws(() => call(owner, 'highered.admissions.application-submit', 'a', { ...initial, term: 'unknown' }), /TERM_NOT_LOADED/)
  call(owner, 'highered.admissions.application-submit', 'a', initial)
  const first = owner.readHandlers['highered.admissions.application-status']({ subject: 'a' })
  assert.equal(first.stage, 'in-review')
  call(owner, 'highered.admissions.document-submission', 'a', { expectedRevision: first.revision, evidenceRef: 'transcript-reference' })
  assert.throws(() => call(owner, 'highered.admissions.decision', 'a', { expectedRevision: first.revision, decision: 'admit' }), /STALE_LIFECYCLE_RECORD/)
  const current = owner.readHandlers['highered.admissions.application-status']({ subject: 'a' })
  call(owner, 'highered.admissions.decision', 'a', { expectedRevision: current.revision, decision: 'admit' })
  assert.equal(owner.readHandlers['highered.admissions.application-status']({ subject: 'a' }).stage, 'admitted')
  assert.equal(owner.readHandlers['highered.admissions.application-status']({ subject: 'b' }).found, false)
  assert.equal(owner.tables().applications[0].stage, undefined, 'stage is derived')
})

test('application status gives evidence references only to the admissions office (8.9.16)', () => {
  const owner = createAdmissionsLifecycleOwner({ createStore: fixtureStore({ terms: [{ term_code: 'F26' }] }) })
  call(owner, 'highered.admissions.application-submit', 'a', { expectedRevision: 'absent', term: 'F26', intendedMajor: 'CS', evidenceRef: 'application-evidence' })
  const read = actor => owner.readHandlers['highered.admissions.application-status']({ subject: 'a', actor })
  call(owner, 'highered.admissions.document-submission', 'a', { expectedRevision: read({ roles: ['admissions-reader'] }).revision, evidenceRef: 'transcript-reference' })
  const office = read({ roles: ['admissions-reader'] })
  assert.deepEqual(office.documents, ['transcript-reference'])
  for (const roles of [['student'], ['registrar'], ['advisor'], []]) {
    const seen = read({ roles })
    assert.equal(seen.documents, undefined, `${roles} got the document references`)
    assert.equal(seen.documentCount, 1)
    const { revision, ...body } = seen // this fixture's revision is a JSON dump of the row; the real store's is checked over the launcher
    assert.ok(!JSON.stringify(body).includes('transcript-reference'), `${roles} saw an evidence reference`)
    assert.equal(seen.revision, office.revision, 'the revision a writer needs is still returned')
  }
  assert.equal(read(undefined).documents, undefined, 'a missing actor is treated as outside the office')
})
