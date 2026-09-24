import assert from 'node:assert/strict'
import test from 'node:test'

import { conferCertificateRecord, createCertificateRecordForReview, issueCertificateDocument, revokeCertificateRecord } from './certificate-records.js'

const candidate = {
  id: 'certificate-candidate-community-data-learner-1-v3', state: 'eligible_for_records_review', studentId: 'learner-1', determinedAt: '2026-12-18T16:00:00Z',
  programSnapshot: { id: 'certificate-community-data', title: 'Community Data Certificate', version: 3, catalogReleaseId: 'catalog-2026-fall', effectiveFrom: '2026-08-01' },
}

test('legal certificate issuance follows records review and transcript posting', () => {
  const pending = createCertificateRecordForReview({ candidate, createdAt: '2026-12-19T09:00:00Z' })
  assert.equal(pending.record.state, 'pending_records_review')
  const conferred = conferCertificateRecord({ record: pending.record, approvedBy: 'registrar-1', transcriptEntryId: 'transcript-1', conferredAt: '2026-12-20T09:00:00Z' })
  const issued = issueCertificateDocument({ record: conferred.record, documentNumber: 'CERT-2026-001', templateVersion: 'certificate-v2', issuedBy: 'registrar-1', issuedAt: '2026-12-20T10:00:00Z' })
  assert.equal(issued.record.legalDocument.documentNumber, 'CERT-2026-001')
  assert.equal(revokeCertificateRecord({ record: issued.record, revokedBy: 'registrar-1', reason: 'Document issued in error' }).record.state, 'revoked')
})

test('records cannot issue a legal document from an advisory candidate', () => {
  const result = issueCertificateDocument({ record: candidate, documentNumber: 'CERT-1', templateVersion: 'v1', issuedBy: 'registrar-1' })
  assert.equal(result.record, null)
  assert.match(result.errors.join(' '), /conferred/)
})

