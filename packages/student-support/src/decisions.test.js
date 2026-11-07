import test from 'node:test'
import assert from 'node:assert/strict'
import { createSupportDecisionOwner } from './decisions.js'

const at = '2026-11-06T12:00:00.000Z'
test('support owner requires both live and case consent, the case owner, and records only one routed outcome', () => {
  let tables = {}, live = []
  const owner = createSupportDecisionOwner({ consentForStudent: () => live, createStore: () => ({ tables: () => tables, execute: (call, decide) => {
    const answer = decide({ tables, ...call, at })
    if (!answer.result?.ok) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer
  } }) })
  const run = (key, payload, actor = { id: 'coach' }, subject = 'student') => owner.actionHandlers[`highered.support.${key}`]({ payload, actor, subject })
  assert.throws(() => run('case-route', { caseId: 'C1' }), { code: 'CASE_NOT_FOUND' })
  assert.throws(() => run('record-intake', { caseId: 'C1', category: 'invalid', evidenceRef: 'intake:1' }), { code: 'INTAKE_INVALID' })
  assert.equal(run('record-intake', { caseId: 'C1', category: 'Academic coaching', evidenceRef: 'intake:1' }).kind, undefined)
  assert.throws(() => run('case-route', { caseId: 'C1' }), { code: 'CONSENT_REQUIRED' })
  assert.throws(() => run('case-consent', { caseId: 'C1', granted: true }), { code: 'CONSENT_SUBJECT_REQUIRED' })
  assert.throws(() => run('case-consent', { caseId: 'C1', granted: 'yes' }, { id: 'student' }), { code: 'REFUSED' })
  run('case-consent', { caseId: 'C1', granted: true }, { id: 'student' })
  assert.throws(() => run('case-route', { caseId: 'C1' }), { code: 'CONSENT_REQUIRED' })
  live = ['support-referral']
  assert.throws(() => run('case-route', { caseId: 'C1' }, { id: 'other-coach' }), { code: 'CASE_OWNER_REQUIRED' })
  run('case-consent', { caseId: 'C1', granted: false }, { id: 'student' })
  assert.throws(() => run('case-route', { caseId: 'C1' }), { code: 'CONSENT_REQUIRED' })
  run('case-consent', { caseId: 'C1', granted: true }, { id: 'student' })
  assert.equal(run('case-route', { caseId: 'C1' }).kind, 'case-routing')
  assert.equal(tables.supportCases[0].routedAt, at)
  assert.throws(() => run('case-route', { caseId: 'C1' }), { code: 'ALREADY_ROUTED' })
})