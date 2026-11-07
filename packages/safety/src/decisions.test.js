import test from 'node:test'
import assert from 'node:assert/strict'
import { createSafetyDecisionOwner } from './decisions.js'
import { disclosedView } from './escalation.js'

test('safety owner requires an evidenced request, a separate named safety lead and enforces disclosure expiry', () => {
  let tables = {}
  const owner = createSafetyDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    if (!answer.result?.ok) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer
  } }) })
  const run = (key, payload, actor = { id: 'lead', roles: ['safety-lead'] }) => owner.actionHandlers[`highered.safety.${key}`]({ payload, subject: 'S1', actor })
  assert.throws(() => run('disclosure-decision', { requestId: 'D1', decision: 'approve' }), { code: 'DISCLOSURE_NOT_LOADED' })
  assert.equal(run('record-intake', { id: 'D1', incidentId: 'I1', to: 'counseling', reason: 'Needed for the follow-up', evidenceRef: 'request:1' }, { id: 'responder' }).kind, undefined)
  assert.throws(() => run('disclosure-decision', { requestId: 'D1', decision: 'approve' }, { id: 'responder', roles: ['safety-lead'] }), { code: 'REFUSED' })
  assert.throws(() => run('disclosure-decision', { requestId: 'D1', decision: 'approve' }, { id: 'other', roles: ['institution-admin'] }), { code: 'REFUSED' })
  assert.throws(() => run('disclosure-decision', { requestId: 'D1', decision: 'approve' }, { id: 'counseling', roles: ['safety-lead'] }), { code: 'REFUSED' })
  assert.equal(run('disclosure-decision', { requestId: 'D1', decision: 'approve' }).kind, 'disclosure-decided')
  const row = tables.disclosureRequests[0]
  assert.deepEqual(disclosedView(row, { id: 'I1', severity: 'low', status: 'open', privateDetail: 'never shared' }, row.decidedAt), { severity: 'low', status: 'open' })
  assert.equal(disclosedView(row, { id: 'I1' }, row.expiresAt), null)
  assert.throws(() => run('disclosure-decision', { requestId: 'D1', decision: 'approve' }), { code: 'REFUSED' })
})