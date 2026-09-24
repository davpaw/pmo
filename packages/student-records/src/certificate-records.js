/**
 * Records-owned completion, transcript, and legal-certificate chain.
 * Catalog/Degree Audit may identify an eligible candidate, but only Records
 * can approve the result, post the record, and issue or revoke a document.
 */

export const CERTIFICATE_RECORD_STATES = Object.freeze(['pending_records_review', 'conferred', 'revoked'])

const text = (value) => String(value ?? '').trim()
const validInstant = (value) => Boolean(text(value)) && !Number.isNaN(new Date(value).valueOf())
const clone = (value) => JSON.parse(JSON.stringify(value))

export const createCertificateRecordForReview = ({ candidate, createdAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!candidate || candidate.state !== 'eligible_for_records_review') errors.push('an eligible certificate completion candidate is required')
  if (!text(candidate?.studentId)) errors.push('candidate.studentId is required')
  if (!text(candidate?.programSnapshot?.id) || !Number.isInteger(candidate?.programSnapshot?.version)) errors.push('candidate must contain a versioned program snapshot')
  if (!validInstant(createdAt)) errors.push('createdAt must be an ISO instant')
  if (errors.length) return { record: null, errors }
  return {
    record: {
      id: `certificate-record-${candidate.programSnapshot.id}-${candidate.studentId}-v${candidate.programSnapshot.version}`,
      state: 'pending_records_review', studentId: candidate.studentId, programSnapshot: clone(candidate.programSnapshot),
      candidateId: candidate.id, candidateDeterminedAt: candidate.determinedAt, createdAt,
      policy: 'Pending review is not a conferred credential and may not be shown on an official transcript or issued as a legal certificate.',
    },
    errors: [],
  }
}

/** A designated Records authority officially confers and posts the credential. */
export const conferCertificateRecord = ({ record, approvedBy, transcriptEntryId, conferredAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!record || record.state !== 'pending_records_review') errors.push('only a pending certificate record may be conferred')
  if (!text(approvedBy)) errors.push('approvedBy is required')
  if (!text(transcriptEntryId)) errors.push('transcriptEntryId is required')
  if (!validInstant(conferredAt)) errors.push('conferredAt must be an ISO instant')
  if (errors.length) return { record: null, errors }
  return {
    record: {
      ...clone(record), state: 'conferred', conferredAt, conferredBy: text(approvedBy), transcriptEntryId: text(transcriptEntryId),
      policy: 'This is the official Records decision. The referenced transcript entry is the authoritative academic-history posting.',
    },
    errors: [],
  }
}

/** Binds a legal document identifier and version to an already conferred record. */
export const issueCertificateDocument = ({ record, documentNumber, templateVersion, issuedBy, issuedAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!record || record.state !== 'conferred') errors.push('only a conferred certificate record may receive a legal document')
  if (!text(record?.transcriptEntryId)) errors.push('a transcript entry is required before document issuance')
  if (!text(documentNumber) || !text(templateVersion) || !text(issuedBy)) errors.push('documentNumber, templateVersion, and issuedBy are required')
  if (!validInstant(issuedAt)) errors.push('issuedAt must be an ISO instant')
  if (errors.length) return { record: null, errors }
  return {
    record: {
      ...clone(record), legalDocument: { documentNumber: text(documentNumber), templateVersion: text(templateVersion), issuedBy: text(issuedBy), issuedAt },
    },
    errors: [],
  }
}

export const revokeCertificateRecord = ({ record, revokedBy, reason, revokedAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!record || record.state !== 'conferred') errors.push('only a conferred certificate record may be revoked')
  if (!text(revokedBy) || !text(reason)) errors.push('revokedBy and reason are required')
  if (!validInstant(revokedAt)) errors.push('revokedAt must be an ISO instant')
  if (errors.length) return { record: null, errors }
  return { record: { ...clone(record), state: 'revoked', revokedAt, revokedBy: text(revokedBy), revocationReason: text(reason) }, errors: [] }
}

