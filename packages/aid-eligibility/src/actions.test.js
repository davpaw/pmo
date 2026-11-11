import assert from 'node:assert/strict'
import test from 'node:test'
import { createAidEligibilityActionHandlers } from './actions.js'

test('aid-eligibility records only its own decisions once the approval is still valid', () => {
  const records = []
  const events = []
  const handlers = createAidEligibilityActionHandlers({ records, audit: ({ event }) => events.push(event), now: () => '2026-11-03T00:00:00.000Z' })
  const step = { workUnitId: 'highered.aid-eligibility.exception-review', payload: { outcome: 'manual_review' } }
  const proposal = {
    id: 'proposal-1',
    status: 'approved',
    expiresAt: '2026-11-04T00:00:00.000Z',
    intent: { subject: { id: 'student-1' } },
    steps: [step],
    decision: { policyVersions: ['eligibility.v1'] },
    approvals: [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }],
  }
  const grant = { expiresAt: proposal.expiresAt, approvedBy: ['approver-1'] }

  assert.equal(handlers['highered.aid-eligibility.exception-review']({ proposal, step, actor: { id: 'staff-1' }, grant }).status, 'recorded')
  assert.equal(records.length, 1)
  assert.deepEqual(records[0].policyVersions, ['eligibility.v1'])
  assert.deepEqual(records[0].approvedBy, [{ actorId: 'approver-1', role: 'financial_aid_reviewer' }])
  assert.equal(events[0].type, 'aid-eligibility.action_recorded')
  assert.throws(() => handlers['highered.aid-eligibility.exception-review']({ proposal: { ...proposal, status: 'drafted' }, step, actor: { id: 'staff-1' }, grant }), (error) => error.code === 'NOT_APPROVED')
  assert.throws(() => handlers['highered.aid-eligibility.exception-review']({ proposal: { ...proposal, expiresAt: '2026-11-02T00:00:00.000Z' }, step, actor: { id: 'staff-1' }, grant: { ...grant, expiresAt: '2026-11-02T00:00:00.000Z' } }), (error) => error.code === 'PROPOSAL_EXPIRED')
  assert.throws(() => handlers['highered.aid-eligibility.exception-review']({ proposal, step, actor: { id: 'staff-1' }, grant }), (error) => error.code === 'ALREADY_EXECUTED')
})
