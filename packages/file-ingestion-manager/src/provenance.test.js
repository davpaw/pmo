import test from 'node:test'
import assert from 'node:assert/strict'
import { provenanceFor, platformSource } from './provenance.js'
import { stageEntity } from './sis-sync.js'

const rows = [
  { position: 1, values: { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: '2026FA', status: 'active' }, issues: [] },
  { position: 2, values: { student_id: 'S2', first_name: '', last_name: 'Ng', email: 'ben@college.edu', program_code: 'CS', term_code: '2026FA', status: 'active' }, issues: [] },
]

test('a completed staged record yields its source system, source id, load and time; a failed one yields nothing', () => {
  const done = stageEntity({ entity: 'students', rows, processDate: '2026-11-08', startedAt: '2026-11-08T09:00:00.000Z' })
  const [ok, failed] = done.stagedRecords
  assert.deepEqual(provenanceFor(ok), { sourceSystem: 'sis-edfi-students', sourceRecordId: 'S1', loadId: 'sis-edfi-students|2026-11-08', loadedAt: '2026-11-08T09:00:00.000Z' })
  assert.equal(failed.status, 'failed')
  assert.equal(provenanceFor(failed), null)
  assert.equal(provenanceFor(undefined), null)
  assert.equal(provenanceFor({ ...ok, externalId: '  ' }), null)
})

test('provenance carries no value from the row', () => {
  const done = stageEntity({ entity: 'students', rows, processDate: '2026-11-08', startedAt: '2026-11-08T09:00:00.000Z' })
  assert.doesNotMatch(JSON.stringify(provenanceFor(done.stagedRecords[0])), /Ana|ana@college|Ng/)
})

test('the source text for the platform names the integration and the day, and refuses a malformed day', () => {
  assert.equal(platformSource({ integrationId: 'sis-edfi-students', processDate: '2026-11-08' }), 'sis-edfi-students@2026-11-08')
  assert.throws(() => platformSource({ integrationId: 'sis-edfi-students', processDate: 'yesterday' }), /process date/)
  assert.throws(() => platformSource({ processDate: '2026-11-08' }), /integration/)
})
