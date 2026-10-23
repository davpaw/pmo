import test from 'node:test'
import assert from 'node:assert/strict'
import { CURRENT_CERTIFICATE_TEMPLATE, certificateRenderErrors, renderCertificateDocument } from './certificate-document-template.js'

const conferred = {
  id: 'certificate-record-p-s1-v1', state: 'conferred', studentId: 's1', transcriptEntryId: 'tx-1', conferredAt: '2026-10-20T10:00:00.000Z', conferredBy: 'registrar-1',
  programSnapshot: { id: 'p', version: 1, title: 'Data <Analytics>' },
}
const args = { record: conferred, documentNumber: 'CERT-2026-000001', issuedBy: 'Northstar Registrar', issuedAt: '2026-10-21T09:00:00.000Z' }

test('a conferred record is drawn with its number, issuer and template version', () => {
  const { document, errors } = renderCertificateDocument(args)
  assert.deepEqual(errors, [])
  assert.equal(document.templateVersion, CURRENT_CERTIFICATE_TEMPLATE)
  assert.match(document.body, /CERT-2026-000001/)
  assert.match(document.body, /Northstar Registrar/)
})

test('values are escaped, so a program title cannot inject markup', () => {
  const { document } = renderCertificateDocument(args)
  assert.match(document.body, /Data &lt;Analytics&gt;/)
  assert.doesNotMatch(document.body, /<Analytics>/)
})

test('nothing is drawn before conferral, without a transcript entry, or once revoked', () => {
  for (const record of [{ ...conferred, state: 'pending_records_review' }, { ...conferred, transcriptEntryId: '' }, { ...conferred, state: 'revoked' }]) {
    assert.ok(certificateRenderErrors(record).length)
    assert.equal(renderCertificateDocument({ ...args, record }).document, null)
  }
})

test('an unknown template version, a missing issuer or a bad time is refused', () => {
  assert.match(renderCertificateDocument({ ...args, templateVersion: 'certificate-v9' }).errors.join(), /unknown certificate template/)
  assert.ok(renderCertificateDocument({ ...args, issuedBy: '' }).errors.length)
  assert.ok(renderCertificateDocument({ ...args, issuedAt: 'soon' }).errors.length)
})
