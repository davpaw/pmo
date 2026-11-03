/**
 * Official transcript export and its verification.
 *
 * An export leaves the institution, so it is made only from a student's own request that names the recipient and
 * whose identity check is confirmed, it is signed, and each export returns an audit record that says what happened
 * without carrying the transcript itself. The signing key is not here: the platform passes `sign` and `verify`
 * (the key lives with the platform server, never in this package or the browser). With no signer nothing is
 * produced, so an unsigned official transcript cannot exist.
 *
 * Verification works from the document alone. A receiving institution or employer hands back the exported document;
 * the check says whether it is intact, signed by a key the institution recognizes, unexpired and not withdrawn. It
 * tells the verifier nothing the document did not already contain.
 */
export const TRANSCRIPT_EXPORT_VERSION = 'highered.transcript-export.v1'
export const EXPORT_VALID_DAYS = 90
export const EXPORT_AUDIT_ACTION = 'records.transcript_exported'
export const VERIFY_AUDIT_ACTION = 'records.transcript_verified'

const DAY_MS = 86400000

export const EXPORT_REFUSALS = Object.freeze({
  SIGNER_NOT_CONFIGURED: 'No signing key is configured, so no official transcript can be issued.',
  REQUEST_NOT_FOUND: 'No transcript request with that id is on file.',
  IDENTITY_NOT_CONFIRMED: 'The student’s identity check on this request is not confirmed.',
  ALREADY_SENT: 'This request has already been sent. Ask for a new one.',
  NO_RECORD: 'No academic record is on file for this student.',
  SIGNING_FAILED: 'The transcript could not be signed, so nothing was issued.',
})

/** The same text for the same content: object keys are sorted at every depth, so a signature survives re-serialization. */
export const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

const refuse = (code) => ({ ok: false, code, message: EXPORT_REFUSALS[code] })

/** The part of the document the signature covers: everything except the signature itself. */
const signedPart = (document) => {
  const { signature, ...rest } = document
  return canonicalJson(rest)
}

/**
 * @param {object} options
 * @param {object} options.service the records service; it must offer `transcript` and `requestRecord`
 * @param {(payload: string) => { keyId: string, value: string } | null} options.sign signs the canonical payload (platform-held key)
 * @param {(payload: string, signature: { keyId: string, value: string }) => boolean} options.verify checks a signature
 * @param {() => string} [options.now] an ISO timestamp
 * @param {(prefix: string) => string} options.newId
 */
export const createTranscriptExporter = ({ service, sign, verify, now = () => new Date().toISOString(), newId } = {}) => {
  const withdrawn = new Set()

  return Object.freeze({
    /**
     * Issue the official transcript a request asked for. `executedBy` is the person or service carrying out an
     * approved request: the export is the executor, never the approver (G-003).
     */
    exportTranscript({ requestId, executedBy } = {}) {
      if (typeof sign !== 'function') return refuse('SIGNER_NOT_CONFIGURED')
      const request = service.requestRecord(requestId)
      if (!request) return refuse('REQUEST_NOT_FOUND')
      if (request.identityCheck !== 'confirmed') return refuse('IDENTITY_NOT_CONFIRMED')
      if (request.status === 'sent') return refuse('ALREADY_SENT')
      const transcript = service.transcript(request.studentId)
      if (!transcript) return refuse('NO_RECORD')

      const issuedAt = now()
      const document = {
        version: TRANSCRIPT_EXPORT_VERSION,
        documentId: newId('transcript'),
        issuedAt,
        validUntil: new Date(Date.parse(issuedAt) + EXPORT_VALID_DAYS * DAY_MS).toISOString(),
        recipient: request.recipient,
        purpose: request.purpose,
        transcript: { ...transcript, official: true },
      }
      let signature = null
      try { signature = sign(canonicalJson(document)) } catch { signature = null }
      if (!signature?.keyId || !signature?.value) return refuse('SIGNING_FAILED')

      return {
        ok: true,
        document: { ...document, signature: { keyId: signature.keyId, value: signature.value } },
        // What the platform records: who, what, to whom and why, never the grades.
        audit: {
          action: EXPORT_AUDIT_ACTION, at: issuedAt, subject: request.studentId, actor: executedBy || 'records',
          requestId, documentId: document.documentId, recipient: request.recipient, purpose: request.purpose, keyId: signature.keyId,
        },
      }
    },

    /** Withdraw an issued document, for example one sent in error; verification then says so. */
    withdraw(documentId) { withdrawn.add(String(documentId)); return { ok: true, documentId: String(documentId) } },

    /**
     * Verify an exported document. The answer is yes or no with reasons and the few facts the document states about
     * itself; it never returns the transcript.
     */
    verifyTranscript(document, { at = now() } = {}) {
      const reasons = []
      if (!document || typeof document !== 'object' || Array.isArray(document)) return { valid: false, reasons: ['Not a transcript document.'] }
      if (document.version !== TRANSCRIPT_EXPORT_VERSION) reasons.push('Unknown document version.')
      if (!document.signature?.keyId || !document.signature?.value) reasons.push('The document is not signed.')
      else {
        let intact = false
        try { intact = typeof verify === 'function' && verify(signedPart(document), document.signature) === true } catch { intact = false }
        if (!intact) reasons.push('The signature does not match the document, or the signing key is not recognized.')
      }
      if (document.validUntil && Date.parse(at) > Date.parse(document.validUntil)) reasons.push('The document has expired.')
      if (withdrawn.has(String(document.documentId))) reasons.push('The institution has withdrawn this document.')
      const valid = reasons.length === 0
      return {
        valid, reasons,
        ...(valid ? { documentId: document.documentId, issuedAt: document.issuedAt, validUntil: document.validUntil, recipient: document.recipient } : {}),
        audit: { action: VERIFY_AUDIT_ACTION, at, documentId: document?.documentId ?? null, valid },
      }
    },
  })
}

/** A handler in the platform's shape, so the verification API can be mounted without this package knowing the transport. */
export const createTranscriptVerificationHandler = (exporter) => ({ query } = {}) => ({ found: true, ...exporter.verifyTranscript(query?.document) })
