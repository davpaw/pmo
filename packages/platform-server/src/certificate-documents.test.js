import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog } from '@highered/demo-state'
import { createAuditSigner } from './audit-signer.js'
import { CERTIFICATE_ISSUED_EVENT, CERTIFICATE_REVOKED_EVENT, CertificateDocumentError, createCertificateDocumentStore } from './certificate-documents.js'

const memory = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) } }
const render = ({ record, templateVersion = 'certificate-v1', documentNumber, issuedBy }) => (record?.state === 'conferred'
  ? { document: { templateVersion, mediaType: 'text/plain', body: `${documentNumber} ${record.studentId} ${issuedBy}` }, errors: [] }
  : { document: null, errors: ['not conferred'] })
const KEY = 'c'.repeat(40)
const actor = { id: 'registrar-1' }
const conferred = { id: 'rec-1', state: 'conferred', studentId: 's1', transcriptEntryId: 'tx-1' }
const revokedRecord = { ...conferred, state: 'revoked', revokedBy: 'registrar-2', revocationProposalId: 'prop-9', revocationReason: 'issued in error' }
const setup = (extra = {}) => {
  const storage = memory()
  const audit = createAuditLog({ storage: memory() })
  const make = () => createCertificateDocumentStore({ storage, signer: createAuditSigner(KEY), render, issuer: 'Northstar Registrar', audit, now: () => '2026-10-21T09:00:00.000Z', ...extra })
  return { storage, audit, store: make(), make }
}
const refused = (fn, code) => assert.throws(fn, (error) => error instanceof CertificateDocumentError && error.code === code)

test('issuing records the template version, issuer, number and time, signs it, and audits it', () => {
  const { store, audit } = setup()
  const doc = store.issue({ actor, record: conferred })
  assert.equal(doc.documentNumber, 'CERT-2026-000001')
  assert.equal(doc.templateVersion, 'certificate-v1')
  assert.equal(doc.issuedBy, 'Northstar Registrar')
  assert.equal(doc.issuedAt, '2026-10-21T09:00:00.000Z')
  assert.equal(doc.status, 'valid')
  assert.deepEqual(store.verify(doc.documentNumber), { found: true, valid: true, revoked: false })
  assert.deepEqual(audit.entries().map((e) => e.event.type), [CERTIFICATE_ISSUED_EVENT])
})

test('issuance is impossible before conferral', () => {
  const { store, audit } = setup()
  for (const record of [{ ...conferred, state: 'pending_records_review' }, { ...conferred, transcriptEntryId: '' }, { ...conferred, state: 'revoked' }, null]) {
    refused(() => store.issue({ actor, record }), 'NOT_CONFERRED')
  }
  assert.equal(store.list().length, 0)
  assert.equal(audit.entries().length, 0)
})

test('a record gets one document, numbers do not repeat, and an anonymous caller is refused', () => {
  const { store } = setup()
  store.issue({ actor, record: conferred })
  refused(() => store.issue({ actor, record: conferred }), 'ALREADY_ISSUED')
  assert.equal(store.issue({ actor, record: { ...conferred, id: 'rec-2' } }).documentNumber, 'CERT-2026-000002')
  refused(() => store.issue({ record: { ...conferred, id: 'rec-3' } }), 'ACTOR_REQUIRED')
})

test('an edited body or a signature made with another key is found', () => {
  const { store, storage, make } = setup()
  const { documentNumber } = store.issue({ actor, record: conferred })
  const saved = JSON.parse(storage.getItem('certificate-documents-v1'))
  saved.documents[0].body += ' edited'
  storage.setItem('certificate-documents-v1', JSON.stringify(saved))
  assert.equal(make().verify(documentNumber).reason, 'the document body was changed')

  saved.documents[0].body = saved.documents[0].body.replace(' edited', '')
  storage.setItem('certificate-documents-v1', JSON.stringify(saved))
  const other = createCertificateDocumentStore({ storage, signer: createAuditSigner('z'.repeat(40)), render, issuer: 'x' })
  assert.equal(make().verify(documentNumber).valid, true)
  assert.equal(other.verify(documentNumber).reason, 'the signature does not match')
})

test('revocation needs Records to have revoked the record, then marks the document and audits it', () => {
  const { store, audit, make } = setup()
  const { documentNumber } = store.issue({ actor, record: conferred })
  refused(() => store.revoke({ actor, documentNumber, record: conferred }), 'NOT_REVOKED_BY_RECORDS')
  refused(() => store.revoke({ actor, documentNumber, record: { ...revokedRecord, id: 'other' } }), 'NOT_REVOKED_BY_RECORDS')
  refused(() => store.revoke({ actor, documentNumber, record: { ...revokedRecord, revocationProposalId: '' } }), 'NOT_REVOKED_BY_RECORDS')
  assert.equal(store.get(documentNumber).status, 'valid')

  const doc = store.revoke({ actor, documentNumber, record: revokedRecord })
  assert.equal(doc.status, 'revoked')
  assert.equal(doc.revocationReason, 'issued in error')
  assert.equal(store.verify(documentNumber).revoked, true)
  const event = audit.entries().at(-1).event
  assert.equal(event.type, CERTIFICATE_REVOKED_EVENT)
  assert.equal(event.causedBy.proposalId, 'prop-9')
  assert.equal(make().get(documentNumber).status, 'revoked', 'revocation survives a restart')
  refused(() => store.revoke({ actor, documentNumber, record: revokedRecord }), 'ALREADY_REVOKED')
  refused(() => store.revoke({ actor, documentNumber: 'CERT-nope', record: revokedRecord }), 'NOT_FOUND')
})

test('an unreadable store stops startup instead of starting empty', () => {
  const { storage, make } = setup()
  storage.setItem('certificate-documents-v1', '{not json')
  refused(() => make(), 'CERTIFICATE_STORE_CORRUPT')
  storage.setItem('certificate-documents-v1', '[]')
  refused(() => make(), 'CERTIFICATE_STORE_CORRUPT')
})
