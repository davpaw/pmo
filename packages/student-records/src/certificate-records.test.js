import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createProposalService } from '../../proposals/src/proposal-service.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createPolicy } from '../../../src/contracts/policy.js'

import {
  certificateActionStep, conferCertificateRecord, createCertificateRecordForReview, issueCertificateDocument, revokeCertificateRecord,
} from './certificate-records.js'

const candidate = {
  id: 'certificate-candidate-community-data-learner-1-v3', state: 'eligible_for_records_review', studentId: 'learner-1', determinedAt: '2026-12-18T16:00:00Z',
  programSnapshot: { id: 'certificate-community-data', title: 'Community Data Certificate', version: 3, catalogReleaseId: 'catalog-2026-fall', effectiveFrom: '2026-08-01' },
}
// Raising autonomy so an agent may submit for approval is a separate, reviewed policy.
const raise = createPolicy({ id: 'test.raise-records', kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-01-01', explanation: 'Records may submit for approval.', appliesTo: { moduleIds: ['records'] } })
const registrar = { kind: 'person', id: 'registrar-1', role: 'registrar', roles: ['registrar'] }

const harness = () => {
  const service = createProposalService({ policies: [raise, ...ACADEMIC_POLICIES], audit: createAuditLog({ storage: createMemoryStorage() }), now: () => '2026-12-19T12:00:00.000Z' })
  /** Propose a step, route it through policy, and have the registrar approve it. */
  const approved = (record, action, reason) => {
    const { id } = service.draft({
      intent: createIntent({ subject: { id: record.studentId, roles: ['student'] }, goal: `${action} certificate` }),
      agentId: 'registrar-agent', steps: [certificateActionStep({ record, action, reason })], rationale: 'Degree audit found the requirements met.',
    })
    service.checkPolicy(id)
    service.submitForApproval(id)
    return service.approve(id, { actor: registrar, rationale: 'Reviewed the audit.' })
  }
  return { service, approved }
}

test('legal certificate issuance follows registrar approval, records review and transcript posting', () => {
  const { approved } = harness()
  const pending = createCertificateRecordForReview({ candidate, createdAt: '2026-12-19T09:00:00Z' })
  assert.equal(pending.record.state, 'pending_records_review')

  const conferral = approved(pending.record, 'confer')
  const conferred = conferCertificateRecord({ record: pending.record, proposal: conferral, transcriptEntryId: 'transcript-1', conferredAt: '2026-12-20T09:00:00Z' })
  assert.deepEqual(conferred.errors, [])
  assert.equal(conferred.record.conferredBy, 'registrar-1')
  assert.equal(conferred.record.conferralProposalId, conferral.id)

  const issued = issueCertificateDocument({ record: conferred.record, documentNumber: 'CERT-2026-001', templateVersion: 'certificate-v2', issuedBy: 'registrar-1', issuedAt: '2026-12-20T10:00:00Z' })
  assert.equal(issued.record.legalDocument.documentNumber, 'CERT-2026-001')

  const revocation = approved(issued.record, 'revoke', 'Document issued in error')
  const revoked = revokeCertificateRecord({ record: issued.record, proposal: revocation })
  assert.equal(revoked.record.state, 'revoked')
  assert.equal(revoked.record.revocationReason, 'Document issued in error')
  assert.equal(revoked.record.revocationProposalId, revocation.id)
})

test('conferral needs an approved proposal for this record and this student', () => {
  const { service, approved } = harness()
  const pending = createCertificateRecordForReview({ candidate }).record
  const other = createCertificateRecordForReview({ candidate: { ...candidate, id: 'c2', studentId: 'learner-2' } }).record
  const confer = (record, proposal) => conferCertificateRecord({ record, proposal, transcriptEntryId: 't-1' })

  assert.match(confer(pending, undefined).errors.join(' '), /approved proposal is required/)

  // Waiting for the registrar is not approval.
  const { id } = service.draft({
    intent: createIntent({ subject: { id: pending.studentId, roles: ['student'] }, goal: 'Confer certificate' }),
    agentId: 'registrar-agent', steps: [certificateActionStep({ record: pending, action: 'confer' })], rationale: 'Requirements met.',
  })
  service.checkPolicy(id)
  const waiting = service.submitForApproval(id)
  assert.equal(waiting.status, 'awaiting_approval')
  assert.match(confer(pending, waiting).errors.join(' '), /has not been approved/)

  // An approval for another student's record, or for another action, does not carry over.
  const forOther = approved(other, 'confer')
  assert.match(confer(pending, forOther).errors.join(' '), /does not confer this certificate record/)
  assert.match(confer(other, approved(other, 'confer')).errors.join(' ') || 'none', /none/)
  const revokeApproval = approved(pending, 'revoke', 'x')
  assert.match(confer(pending, revokeApproval).errors.join(' '), /does not confer/)

  // A hand-built proposal with a typed-in approver is not an approval.
  const forged = { id: 'p', status: 'approved', steps: waiting.steps, approvals: [{ actorId: 'registrar-1' }], intent: waiting.intent, decision: { executable: false } }
  assert.match(confer(pending, forged).errors.join(' '), /has not been approved/)
})

test('revocation needs an approved proposal that states why', () => {
  const { approved } = harness()
  const pending = createCertificateRecordForReview({ candidate }).record
  const conferred = conferCertificateRecord({ record: pending, proposal: approved(pending, 'confer'), transcriptEntryId: 't-1' }).record
  const noReason = revokeCertificateRecord({ record: conferred, proposal: approved(conferred, 'revoke') })
  assert.equal(noReason.record, null)
  assert.match(noReason.errors.join(' '), /reason for revocation/)
  assert.equal(revokeCertificateRecord({ record: pending, proposal: approved(pending, 'revoke', 'x') }).record, null, 'only a conferred record can be revoked')
})

test('records cannot issue a legal document from an advisory candidate', () => {
  const result = issueCertificateDocument({ record: candidate, documentNumber: 'CERT-1', templateVersion: 'v1', issuedBy: 'registrar-1' })
  assert.equal(result.record, null)
  assert.match(result.errors.join(' '), /conferred/)
})
