import { createHash } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'

/**
 * Legal certificate documents: render, sign, store, revoke. Records decides; this store only binds what Records
 * decided.
 *
 *   issue    needs a record Records has conferred (state "conferred" with its transcript entry). The store assigns
 *            the document number, renders with the template version asked for, signs the result and keeps one
 *            document for each record, along with the template version, issuer and time.
 *   revoke   needs the record Records has already revoked through an approved proposal. The store marks the
 *            document revoked and writes an audited Records event; it never revokes on its own say-so.
 *   verify   recomputes the body hash and checks the signature, so an edited body or a forged document is found.
 *
 * `render` is injected (the catalog owns the template) and `signer` is a createAuditSigner over the certificate
 * signing key, which is read from the secret store and never kept here. A store that cannot be read is an error at
 * startup, never an empty store: forgetting that a document was revoked would make it valid again.
 */
export const CERTIFICATE_DOCUMENTS_KEY = 'certificate-documents-v1'
export const CERTIFICATE_ISSUED_EVENT = 'records.certificate_document_issued'
export const CERTIFICATE_REVOKED_EVENT = 'records.certificate_document_revoked'

export class CertificateDocumentError extends Error {
  constructor(message, code = 'CERTIFICATE_DOCUMENT_INVALID', status = 400, errors = []) {
    super(message)
    this.name = 'CertificateDocumentError'
    this.code = code
    this.status = status
    this.errors = errors
  }
}

const text = (value) => String(value ?? '').trim()
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
/** What the signature covers: every field that makes the document what it is, and the hash of its body. */
const signedPayload = (doc) => JSON.stringify([doc.documentNumber, doc.recordId, doc.studentId, doc.templateVersion, doc.issuedBy, doc.issuedAt, doc.bodyHash])

export const createCertificateDocumentStore = ({
  storage, signer, render, issuer, audit = null, key = CERTIFICATE_DOCUMENTS_KEY, now = () => new Date().toISOString(),
} = {}) => {
  if (!storage) throw new TypeError('createCertificateDocumentStore needs storage.')
  if (!signer?.sign || !signer?.verify) throw new TypeError('createCertificateDocumentStore needs a signer.')
  if (typeof render !== 'function') throw new TypeError('createCertificateDocumentStore needs a render function.')
  if (!text(issuer)) throw new TypeError('createCertificateDocumentStore needs the issuer name.')

  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return { sequence: 0, documents: [] }
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new CertificateDocumentError('The certificate document store is unreadable. Restore it from backup before starting.', 'CERTIFICATE_STORE_CORRUPT', 500) }
    if (!parsed || !Number.isInteger(parsed.sequence) || !Array.isArray(parsed.documents)) throw new CertificateDocumentError('The certificate document store is not in the expected shape.', 'CERTIFICATE_STORE_CORRUPT', 500)
    return parsed
  }
  let state = load()
  const persist = (next) => {
    storage.setItem(key, JSON.stringify(next))
    state = next
  }
  const find = (documentNumber) => state.documents.find((doc) => doc.documentNumber === text(documentNumber))
  const view = (doc) => ({ ...doc, status: doc.revokedAt ? 'revoked' : 'valid' })
  const emit = (type, actor, doc, extra = {}) => audit?.append({
    event: createEvent({
      type, entityRefs: [{ type: 'certificate_document', id: doc.documentNumber }, { type: 'certificate_record', id: doc.recordId }, { type: 'student', id: doc.studentId }],
      actor: { kind: 'person', id: actor.id }, at: doc.revokedAt || doc.issuedAt, ...extra,
      payload: { documentNumber: doc.documentNumber, recordId: doc.recordId, templateVersion: doc.templateVersion, issuedBy: doc.issuedBy, ...(doc.revokedAt ? { revocationReason: doc.revocationReason } : {}) },
    }),
  })

  return {
    get: (documentNumber) => { const doc = find(documentNumber); return doc ? view(doc) : null },
    forRecord: (recordId) => { const doc = state.documents.find((item) => item.recordId === recordId); return doc ? view(doc) : null },
    list: ({ studentId } = {}) => state.documents.filter((doc) => !studentId || doc.studentId === studentId).map(view),

    /** Issue the legal document for a conferred record. A record has at most one document. */
    issue({ actor, record, templateVersion } = {}) {
      if (!actor?.id) throw new CertificateDocumentError('A certificate is issued by a signed-in person.', 'ACTOR_REQUIRED', 401)
      if (record?.id && state.documents.some((doc) => doc.recordId === record.id)) throw new CertificateDocumentError('This record already has a certificate document.', 'ALREADY_ISSUED', 409)
      if (record?.state !== 'conferred' || !text(record?.transcriptEntryId)) {
        const errors = ['only a conferred certificate record with a transcript entry may receive a legal document']
        throw new CertificateDocumentError(`This certificate cannot be issued: ${errors[0]}`, 'NOT_CONFERRED', 409, errors)
      }
      const issuedAt = now()
      const documentNumber = `CERT-${issuedAt.slice(0, 4)}-${String(state.sequence + 1).padStart(6, '0')}`
      const { document, errors } = render({ record, ...(templateVersion ? { templateVersion } : {}), documentNumber, issuedBy: issuer, issuedAt })
      if (!document) throw new CertificateDocumentError(`This certificate cannot be issued: ${errors.join('; ')}`, 'NOT_CONFERRED', 409, errors)
      const doc = {
        documentNumber, recordId: record.id, studentId: record.studentId, transcriptEntryId: record.transcriptEntryId,
        templateVersion: document.templateVersion, mediaType: document.mediaType, issuedBy: issuer, issuedAt, issuedByActor: actor.id,
        body: document.body, bodyHash: sha256(document.body),
      }
      doc.signature = signer.sign(signedPayload(doc))
      persist({ sequence: state.sequence + 1, documents: [...state.documents, doc] })
      emit(CERTIFICATE_ISSUED_EVENT, actor, doc)
      return view(doc)
    },

    /**
     * Mark a document revoked. `record` is the record Records revoked (state "revoked", with the approved proposal
     * that did it); a record still conferred cannot revoke its document.
     */
    revoke({ actor, documentNumber, record } = {}) {
      if (!actor?.id) throw new CertificateDocumentError('A revocation is recorded by a signed-in person.', 'ACTOR_REQUIRED', 401)
      const doc = find(documentNumber)
      if (!doc) throw new CertificateDocumentError('There is no such certificate document.', 'NOT_FOUND', 404)
      if (doc.revokedAt) throw new CertificateDocumentError('This certificate document is already revoked.', 'ALREADY_REVOKED', 409)
      const errors = []
      if (record?.state !== 'revoked') errors.push('Records has not revoked this certificate record')
      if (record?.id !== doc.recordId) errors.push('the record is not the one this document was issued for')
      if (!text(record?.revocationProposalId)) errors.push('the revocation has no approved proposal')
      if (!text(record?.revocationReason)) errors.push('the revocation has no reason')
      if (errors.length) throw new CertificateDocumentError(`Revocation must be a Records decision: ${errors.join('; ')}`, 'NOT_REVOKED_BY_RECORDS', 409, errors)
      const revoked = { ...doc, revokedAt: now(), revokedBy: text(record.revokedBy), revocationProposalId: record.revocationProposalId, revocationReason: text(record.revocationReason) }
      persist({ ...state, documents: state.documents.map((item) => (item === doc ? revoked : item)) })
      emit(CERTIFICATE_REVOKED_EVENT, actor, revoked, { causedBy: { proposalId: record.revocationProposalId } })
      return view(revoked)
    },

    /** Check a stored document: body unchanged, signature genuine, and whether it has been revoked. */
    verify(documentNumber) {
      const doc = find(documentNumber)
      if (!doc) return { found: false, valid: false, reason: 'no such document' }
      if (sha256(doc.body) !== doc.bodyHash) return { found: true, valid: false, reason: 'the document body was changed' }
      if (!signer.verify(signedPayload(doc), doc.signature)) return { found: true, valid: false, reason: 'the signature does not match' }
      return doc.revokedAt ? { found: true, valid: false, revoked: true, reason: 'the document was revoked' } : { found: true, valid: true, revoked: false }
    },
  }
}
