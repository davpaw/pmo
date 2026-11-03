import assert from 'node:assert/strict'
import { createHmac, timingSafeEqual } from 'node:crypto'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { createRecordsService } from './service.js'
import {
  EXPORT_AUDIT_ACTION, EXPORT_VALID_DAYS, VERIFY_AUDIT_ACTION, canonicalJson, createTranscriptExporter, createTranscriptVerificationHandler,
} from './transcript-export.js'

const dataset = defaultDataset()
const KEY = 'test-only-signing-key'
const sign = (payload) => ({ keyId: 'k1', value: createHmac('sha256', KEY).update(payload).digest('hex') })
const verify = (payload, signature) => {
  if (signature.keyId !== 'k1') return false
  const expected = Buffer.from(sign(payload).value)
  const given = Buffer.from(String(signature.value))
  return expected.length === given.length && timingSafeEqual(expected, given)
}
let counter = 0
const newId = (prefix) => `${prefix}-${++counter}`
const NOW = '2026-10-27T12:00:00.000Z'

const withRequest = (overrides = {}) => {
  const student = dataset.tables.students.find((item) => dataset.tables.transcripts.some((row) => row.studentId === item.id))
  const request = { id: 'TR-X', studentId: student.id, recipient: 'another institution', purpose: 'Transfer application', identityCheck: 'confirmed', status: 'received', requestedAt: NOW, ...overrides }
  const service = createRecordsService({ ...dataset, tables: { ...dataset.tables, transcriptRequests: [request, ...dataset.tables.transcriptRequests] } })
  return { service, request, student }
}
const exporterFor = (service, extra = {}) => createTranscriptExporter({ service, sign, verify, now: () => NOW, newId, ...extra })

test('canonical text is the same whatever order the keys arrive in', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: [2, { y: 1, x: 2 }], c: undefined } }), canonicalJson({ a: { d: [2, { x: 2, y: 1 }] }, b: 1 }))
})

test('a confirmed request produces a signed official transcript for that recipient, with an audit record that holds no grades', () => {
  const { service, student } = withRequest()
  const result = exporterFor(service).exportTranscript({ requestId: 'TR-X', executedBy: 'registrar-1' })
  assert.equal(result.ok, true)
  assert.equal(result.document.transcript.official, true)
  assert.equal(result.document.recipient, 'another institution')
  assert.equal(result.document.signature.keyId, 'k1')
  assert.equal(Date.parse(result.document.validUntil) - Date.parse(result.document.issuedAt), EXPORT_VALID_DAYS * 86400000)
  assert.equal(result.audit.action, EXPORT_AUDIT_ACTION)
  assert.equal(result.audit.subject, student.id)
  assert.equal(result.audit.actor, 'registrar-1')
  assert.ok(!JSON.stringify(result.audit).includes('cumulativeGpa'))
})

test('nothing is issued without a signer, without a request, without a confirmed identity, or twice', () => {
  const { service } = withRequest()
  assert.equal(createTranscriptExporter({ service, newId, now: () => NOW }).exportTranscript({ requestId: 'TR-X' }).code, 'SIGNER_NOT_CONFIGURED')
  assert.equal(exporterFor(service).exportTranscript({ requestId: 'nope' }).code, 'REQUEST_NOT_FOUND')
  assert.equal(exporterFor(withRequest({ identityCheck: 'pending' }).service).exportTranscript({ requestId: 'TR-X' }).code, 'IDENTITY_NOT_CONFIRMED')
  assert.equal(exporterFor(withRequest({ status: 'sent' }).service).exportTranscript({ requestId: 'TR-X' }).code, 'ALREADY_SENT')
  assert.equal(exporterFor(withRequest({ studentId: 'ghost' }).service).exportTranscript({ requestId: 'TR-X' }).code, 'NO_RECORD')
})

test('a signer that fails or returns nothing issues nothing', () => {
  const { service } = withRequest()
  assert.equal(exporterFor(service, { sign: () => { throw new Error('key offline') } }).exportTranscript({ requestId: 'TR-X' }).code, 'SIGNING_FAILED')
  assert.equal(exporterFor(service, { sign: () => null }).exportTranscript({ requestId: 'TR-X' }).code, 'SIGNING_FAILED')
})

test('an issued document verifies, and the answer does not return the transcript', () => {
  const { service } = withRequest()
  const exporter = exporterFor(service)
  const { document } = exporter.exportTranscript({ requestId: 'TR-X' })
  const answer = exporter.verifyTranscript(JSON.parse(JSON.stringify(document)))
  assert.equal(answer.valid, true)
  assert.deepEqual(answer.reasons, [])
  assert.equal(answer.recipient, 'another institution')
  assert.ok(!('transcript' in answer))
  assert.equal(answer.audit.action, VERIFY_AUDIT_ACTION)
})

test('a changed grade, a missing signature, an unknown key, an expiry and a withdrawal each fail verification', () => {
  const { service } = withRequest()
  const exporter = exporterFor(service)
  const { document } = exporter.exportTranscript({ requestId: 'TR-X' })

  const edited = structuredClone(document)
  edited.transcript.cumulativeGpa = 4
  assert.equal(exporter.verifyTranscript(edited).valid, false)

  const unsigned = structuredClone(document)
  delete unsigned.signature
  assert.match(exporter.verifyTranscript(unsigned).reasons[0], /not signed/)

  const foreign = structuredClone(document)
  foreign.signature.keyId = 'other'
  assert.match(exporter.verifyTranscript(foreign).reasons[0], /signature does not match/)

  assert.match(exporter.verifyTranscript(document, { at: '2027-06-01T00:00:00.000Z' }).reasons.join(' '), /expired/)

  exporter.withdraw(document.documentId)
  assert.match(exporter.verifyTranscript(document).reasons.join(' '), /withdrawn/)

  assert.equal(exporter.verifyTranscript(null).valid, false)
  assert.equal(exporter.verifyTranscript([]).valid, false)
})

test('with no verifier configured nothing verifies', () => {
  const { service } = withRequest()
  const { document } = exporterFor(service).exportTranscript({ requestId: 'TR-X' })
  assert.equal(createTranscriptExporter({ service, newId, now: () => NOW }).verifyTranscript(document).valid, false)
})

test('the verification handler answers in the platform shape', () => {
  const { service } = withRequest()
  const exporter = exporterFor(service)
  const { document } = exporter.exportTranscript({ requestId: 'TR-X' })
  const handler = createTranscriptVerificationHandler(exporter)
  assert.equal(handler({ query: { document } }).valid, true)
  assert.equal(handler({ query: {} }).valid, false)
  assert.equal(handler().found, true)
})

test('the request record is for the executor and the read handler never exposes the student id', () => {
  const { service } = withRequest()
  assert.equal(service.requestRecord('TR-X').identityCheck, 'confirmed')
  assert.equal(service.requestRecord('nope'), null)
  assert.ok(service.requestsFor(withRequest().student.id).every((item) => !('studentId' in item) && !('identityCheck' in item)))
})
