/**
 * Records-owned completion, transcript, and legal-certificate chain.
 * Catalog/Degree Audit may identify an eligible candidate, but only Records
 * can approve the result, post the record, and issue or revoke a document.
 * Conferral and revocation require a registrar-approved proposal.
 */

export const CERTIFICATE_RECORD_STATES = Object.freeze(['pending_records_review', 'conferred', 'revoked'])
export const CERTIFICATE_CONFERRAL_WORK_UNIT = 'highered.records.certificate-conferral'

const text = (value) => String(value ?? '').trim()
const validInstant = (value) => Boolean(text(value)) && !Number.isNaN(new Date(value).valueOf())
const clone = (value) => JSON.parse(JSON.stringify(value))

/**
 * The step a proposal carries to confer or revoke a certificate. Conferral and
 * revocation are decisions, so they happen only through a proposal the
 * registrar approved: nothing here accepts a name typed in as the approver.
 */
export const certificateActionStep = ({ record, action, reason = '' } = {}) => ({
  workUnitId: CERTIFICATE_CONFERRAL_WORK_UNIT,
  summary: `${action === 'revoke' ? 'Revoke' : 'Confer'} certificate record ${record?.id}`,
  payload: { action, recordId: record?.id, studentId: record?.studentId, ...(text(reason) ? { reason: text(reason) } : {}) },
})

/** Why a proposal does not authorize this action on this record; empty when it does. */
const authorizationErrors = (proposal, record, action) => {
  const errors = []
  const step = (proposal?.steps || []).find((item) => item.workUnitId === CERTIFICATE_CONFERRAL_WORK_UNIT && item.payload?.action === action && item.payload?.recordId === record?.id)
  if (!proposal) return ['an approved proposal is required']
  if (!step) errors.push(`the proposal does not ${action} this certificate record`)
  if (!['approved', 'executed'].includes(proposal.status) || proposal.decision?.executable !== true) errors.push('the proposal has not been approved')
  if (!proposal.approvals?.length) errors.push('the proposal has no recorded approval')
  if (proposal.intent?.subject?.id !== record?.studentId) errors.push('the proposal is about a different student')
  return errors
}

const approversOf = (proposal) => [...new Set(proposal.approvals.map((approval) => approval.actorId))].join(', ')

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
export const conferCertificateRecord = ({ record, proposal, transcriptEntryId, conferredAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!record || record.state !== 'pending_records_review') errors.push('only a pending certificate record may be conferred')
  errors.push(...authorizationErrors(proposal, record, 'confer'))
  if (!text(transcriptEntryId)) errors.push('transcriptEntryId is required')
  if (!validInstant(conferredAt)) errors.push('conferredAt must be an ISO instant')
  if (errors.length) return { record: null, errors }
  return {
    record: {
      ...clone(record), state: 'conferred', conferredAt, conferredBy: approversOf(proposal), conferralProposalId: proposal.id, transcriptEntryId: text(transcriptEntryId),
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

export const revokeCertificateRecord = ({ record, proposal, revokedAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!record || record.state !== 'conferred') errors.push('only a conferred certificate record may be revoked')
  errors.push(...authorizationErrors(proposal, record, 'revoke'))
  const reason = proposal?.steps?.find((item) => item.workUnitId === CERTIFICATE_CONFERRAL_WORK_UNIT)?.payload?.reason
  if (!text(reason)) errors.push('the proposal must state a reason for revocation')
  if (!validInstant(revokedAt)) errors.push('revokedAt must be an ISO instant')
  if (errors.length) return { record: null, errors }
  return { record: { ...clone(record), state: 'revoked', revokedAt, revokedBy: approversOf(proposal), revocationProposalId: proposal.id, revocationReason: text(reason) }, errors: [] }
}

