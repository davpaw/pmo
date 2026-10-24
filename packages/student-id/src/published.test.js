import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { ID_PUBLISHED_ENTITIES, createIdReadHandlersFromPublished, credentialsFromPublished, idTablesFromPublished, issueReadiness, createStudentIdService } from './index.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const DATA = {
  id_credentials: [
    { student_id: 'S1', card_status: 'Ready for issue', photo_status: 'Accepted', issued_date: '2026-08-20', last_sync_date: '2026-10-01' },
    { student_id: 'S2', card_status: 'active' },
  ],
}
const read = (handlers, subject) => handlers['highered.identity.credential-status']({ subject })

test('a credential keeps the status, photo status and dates, and has no card number or access list', () => {
  assert.deepEqual(credentialsFromPublished(source(DATA))[0], { studentId: 'S1', status: 'ready-for-issue', photoStatus: 'accepted', issuedAt: '2026-08-20T00:00:00.000Z', lastSyncedAt: '2026-10-01T00:00:00.000Z', accessSystems: null })
  assert.equal(credentialsFromPublished(source(DATA))[1].photoStatus, 'unknown')
  assert.equal(idTablesFromPublished(source({})), null)
  assert.ok(ID_PUBLISHED_ENTITIES.includes('id_credentials'))
  assert.doesNotMatch(JSON.stringify(credentialsFromPublished(source(DATA))), /cardNumber/)
})

test('a student reads only their own credential, with access marked not loaded and no card digits', () => {
  const handlers = createIdReadHandlersFromPublished(source(DATA))
  assert.deepEqual(read(handlers, 'S1'), {
    found: true, status: 'ready-for-issue', photoStatus: 'accepted', cardEnding: null, issuedAt: '2026-08-20T00:00:00.000Z', lastSyncedAt: '2026-10-01T00:00:00.000Z', accessNotLoaded: true, access: [],
  })
  assert.equal(read(handlers, 'S2').lastSyncedAt, null)
  assert.equal(read(handlers, 'S9').found, false, 'no demonstration credential for someone the college did not publish')
})

test('a card is not called held by sync when the college gave no sync data', () => {
  const base = defaultDataset()
  const readiness = issueReadiness(createStudentIdService({ ...base, tables: { ...base.tables, ...idTablesFromPublished(source(DATA)) } }))
  assert.equal(readiness.readyToIssue, 0)
  assert.equal(readiness.heldBySync, 0)
  assert.equal(readiness.syncNotLoaded, 'fewer than 5')
  assert.deepEqual(readiness.syncExceptionsBySystem, {})
})

test('with nothing published the reads are the demonstration data, or "not loaded" when demonstration is off', () => {
  const demo = read(createIdReadHandlersFromPublished(source({})), 'S1000001')
  assert.equal(demo.found, true)
  assert.match(demo.cardEnding, /^\d{4}$/, 'the demonstration card keeps its last four digits')
  const off = createIdReadHandlersFromPublished(source({}), { demonstration: false })
  assert.deepEqual(read(off, 'S1'), { found: false, notLoaded: true, message: 'Student ID records are not loaded yet.' })
  assert.equal(read(createIdReadHandlersFromPublished(source(DATA), { demonstration: false }), 'S1').found, true)
})
