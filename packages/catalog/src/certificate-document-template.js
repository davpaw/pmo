/**
 * Rendering contract for a legal certificate document. A template is versioned and never edited after it is
 * published: a change is a new version, so a document can always be re-rendered from the version it records.
 * Rendering is pure. It only draws a record that Records has conferred and bound to a document number; signing,
 * storage and revocation belong to the platform server.
 */
export const CERTIFICATE_TEMPLATE_VERSIONS = Object.freeze(['certificate-v1'])
export const CURRENT_CERTIFICATE_TEMPLATE = 'certificate-v1'
export const CERTIFICATE_MEDIA_TYPE = 'text/html; charset=utf-8'

const text = (value) => String(value ?? '').trim()
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = (value) => text(value).replace(/[&<>"']/g, (char) => ESCAPES[char])
const day = (instant) => String(instant).slice(0, 10)

const TEMPLATES = Object.freeze({
  'certificate-v1': ({ record, documentNumber, issuedBy, issuedAt }) => [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8"><title>Certificate</title></head>',
    `<body data-template="certificate-v1" data-document-number="${escape(documentNumber)}">`,
    '<h1>Certificate of completion</h1>',
    `<p>This certifies that student <strong>${escape(record.studentId)}</strong> completed`,
    ` <strong>${escape(record.programSnapshot.title || record.programSnapshot.id)}</strong>`,
    ` (program version ${escape(record.programSnapshot.version)}).</p>`,
    `<p>Conferred ${escape(day(record.conferredAt))} by ${escape(record.conferredBy)}.</p>`,
    `<p>Document ${escape(documentNumber)}, issued ${escape(day(issuedAt))} by ${escape(issuedBy)}.</p>`,
    '</body></html>',
  ].join('\n'),
})

/**
 * Why a record cannot be drawn as a certificate; empty when it can. Issuance is impossible before conferral:
 * the record must be conferred and carry its transcript entry.
 */
export const certificateRenderErrors = (record) => {
  const errors = []
  if (!record || record.state !== 'conferred') errors.push('only a conferred certificate record may be rendered')
  if (!text(record?.transcriptEntryId)) errors.push('a transcript entry is required before a certificate is rendered')
  if (!text(record?.studentId) || !text(record?.programSnapshot?.id)) errors.push('the record must name a student and a program')
  if (!text(record?.conferredAt) || !text(record?.conferredBy)) errors.push('the record must say when and by whom it was conferred')
  return errors
}

/**
 * Draw a certificate from a conferred record.
 * @returns {{ document: { templateVersion: string, mediaType: string, body: string } | null, errors: string[] }}
 */
export const renderCertificateDocument = ({
  record, templateVersion = CURRENT_CERTIFICATE_TEMPLATE, documentNumber, issuedBy, issuedAt,
} = {}) => {
  const errors = certificateRenderErrors(record)
  if (!TEMPLATES[templateVersion]) errors.push(`unknown certificate template version ${text(templateVersion) || '(none)'}`)
  if (!text(documentNumber) || !text(issuedBy)) errors.push('documentNumber and issuedBy are required')
  if (!text(issuedAt) || Number.isNaN(new Date(issuedAt).valueOf())) errors.push('issuedAt must be an ISO instant')
  if (errors.length) return { document: null, errors }
  return {
    document: { templateVersion, mediaType: CERTIFICATE_MEDIA_TYPE, body: TEMPLATES[templateVersion]({ record, documentNumber, issuedBy, issuedAt }) },
    errors: [],
  }
}
