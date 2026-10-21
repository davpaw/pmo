import assert from 'node:assert/strict'
import test from 'node:test'
import { ComplianceRecordError, createComplianceRecords } from './records.js'

const disclosure = { studentId: 'stu-1', recipient: 'State Scholarship Agency', purpose: 'Verify enrollment for an award', records: ['enrollment'], basis: 'student-consent', consentScope: 'disclosure:scholarship', proposalId: 'prop-1', approvedBy: ['registrar-1'] }
const clock = () => { let tick = 0; return () => `2026-10-21T10:00:0${tick++}.000Z` }

test('the disclosure log is append-only and a student sees only their own entries', () => {
  const records = createComplianceRecords({ now: clock() })
  const first = records.logDisclosure(disclosure)
  records.logDisclosure({ ...disclosure, studentId: 'stu-2' })
  assert.equal(first.id, 'disc-00001')
  assert.equal(records.disclosuresFor('stu-1').length, 1)
  assert.equal(records.disclosuresFor('stu-1')[0].recipient, 'State Scholarship Agency')

  // Changing what a caller got back does not change the record.
  const copy = records.disclosuresFor('stu-1')
  copy[0].recipient = 'changed'
  assert.equal(records.disclosuresFor('stu-1')[0].recipient, 'State Scholarship Agency')
})

test('a disclosure needs an accounting: recipient, purpose, records, basis and approvers', () => {
  const records = createComplianceRecords()
  for (const bad of [
    { recipient: '' }, { purpose: ' ' }, { records: [] }, { basis: 'because' }, { approvedBy: [] }, { proposalId: undefined },
  ]) {
    assert.throws(() => records.logDisclosure({ ...disclosure, ...bad }), ComplianceRecordError, JSON.stringify(bad))
  }
  assert.throws(() => records.logDisclosure({ ...disclosure, consentScope: null }), /consent scope/)
  assert.equal(records.counts().disclosures, 0)
  // Other bases do not need a consent scope.
  assert.equal(records.logDisclosure({ ...disclosure, basis: 'school-official', consentScope: null }).consentScope, null)
})

test('a hold suspends disposal until released, and is kept after release', () => {
  const records = createComplianceRecords({ now: clock() })
  assert.equal(records.isHeld({ recordClass: 'transcript', studentId: 'stu-1' }), false)
  const hold = records.placeHold({ recordClass: 'transcript', studentId: 'stu-1', reason: 'litigation', placedBy: 'counsel-1', proposalId: 'prop-2' })
  assert.equal(records.isHeld({ recordClass: 'transcript', studentId: 'stu-1' }), true)
  assert.equal(records.isHeld({ recordClass: 'transcript', studentId: 'stu-2' }), false, 'a hold on one student does not cover another')
  assert.equal(records.isHeld({ recordClass: 'billing', studentId: 'stu-1' }), false)

  const wide = records.placeHold({ recordClass: 'audit-log', reason: 'regulatory', placedBy: 'counsel-1', proposalId: 'prop-3' })
  assert.equal(records.isHeld({ recordClass: 'audit-log', studentId: 'anyone' }), true, 'a class-wide hold covers every student')

  const released = records.releaseHold(hold.id, { releasedBy: 'counsel-1', proposalId: 'prop-4' })
  assert.ok(released.releasedAt)
  assert.equal(records.isHeld({ recordClass: 'transcript', studentId: 'stu-1' }), false)
  assert.deepEqual(records.activeHolds().map((item) => item.id), [wide.id])
  assert.throws(() => records.releaseHold(hold.id, { releasedBy: 'counsel-1', proposalId: 'prop-5' }), /already released/)
  assert.throws(() => records.releaseHold('hold-99999', { releasedBy: 'counsel-1', proposalId: 'prop-5' }), /no hold/)
  assert.equal(records.counts().holds.total, 2, 'a released hold stays on record')
})

test('a hold must name something to hold', () => {
  const records = createComplianceRecords()
  assert.throws(() => records.placeHold({ reason: 'audit', placedBy: 'a', proposalId: 'p' }), /record class, a student/)
})

test('incidents keep their summary in the record and count by status', () => {
  const records = createComplianceRecords({ now: clock() })
  const incident = records.openIncident({ category: 'privacy', severity: 'high', summary: 'A transcript was emailed to the wrong address.', reportedBy: 'reg-1', studentIds: ['stu-1', 'stu-1'], proposalId: 'prop-6' })
  assert.deepEqual(incident.studentIds, ['stu-1'])
  assert.equal(records.incidents({ status: 'open' }).length, 1)
  assert.throws(() => records.openIncident({ category: 'gossip', severity: 'low', summary: 'x', reportedBy: 'a', proposalId: 'p' }), ComplianceRecordError)
})

test('counts can be limited to a date range and hold no personal content', () => {
  const records = createComplianceRecords({ now: clock() })
  records.logDisclosure(disclosure)
  records.logDisclosure({ ...disclosure, proposalId: 'prop-7' })
  const all = records.counts()
  assert.equal(all.disclosures, 2)
  assert.equal(records.counts({ from: '2026-10-21T10:00:01.000Z' }).disclosures, 1)
  assert.equal(records.counts({ to: '2026-01-01' }).disclosures, 0)
  assert.doesNotMatch(JSON.stringify(all), /stu-1|Scholarship/)
})

test('records persist and reload, and a corrupt store stops startup', () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  createComplianceRecords({ storage }).logDisclosure(disclosure)
  assert.equal(createComplianceRecords({ storage }).disclosuresFor('stu-1').length, 1)

  values.set('compliance-records-v1', '{not json')
  assert.throws(() => createComplianceRecords({ storage }), (error) => error.code === 'COMPLIANCE_STORE_CORRUPT')
})

test('a failed write leaves the record unchanged', () => {
  let failing = false
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { if (failing) throw new Error('disk full'); values.set(key, value) } }
  const records = createComplianceRecords({ storage })
  failing = true
  assert.throws(() => records.logDisclosure(disclosure), /disk full/)
  assert.equal(records.counts().disclosures, 0)
})
