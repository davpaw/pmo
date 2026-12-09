import test from 'node:test'
import assert from 'node:assert/strict'
import { createHousingDecisionOwner } from './decisions.js'
import { SLEEP_HABITS } from './service.js'

test('housing owner accepts compatible pairs only once and schedules only approved repairs within crew capacity', () => {
  let tables = {}
  const owner = createHousingDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    if (!answer.result?.ok) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer
  } }) })
  const run = (key, payload, subject = 'S1') => owner.actionHandlers[`highered.housing.${key}`]({ payload, subject, actor: { id: 'office' } })
  assert.throws(() => run('roommate-decision', { a: 'S1', b: 'S2' }), { code: 'PREFERENCES_NOT_LOADED' })
  for (const subject of ['S1', 'S2']) assert.equal(run('record-intake', { kind: 'preference', id: subject, sleep: SLEEP_HABITS[0], guests: 'rarely', cleanliness: 3, smokes: false, needsAccessibleRoom: false, evidenceRef: 'preferences:1' }, subject).kind, undefined)
  assert.throws(() => run('roommate-decision', { a: 'S2', b: 'S1' }), { code: 'SUBJECT_MISMATCH' })
  tables.roommatePreferences[1].smokes = true
  assert.throws(() => run('roommate-decision', { a: 'S1', b: 'S2' }), { code: 'MATCH_REFUSED' })
  tables.roommatePreferences[1].smokes = false
  assert.equal(run('roommate-decision', { a: 'S1', b: 'S2' }).kind, 'roommates-matched')
  assert.throws(() => run('roommate-decision', { a: 'S1', b: 'S2' }), { code: 'ALREADY_MATCHED' })
  assert.throws(() => run('maintenance-schedule', { requestId: 'R1', crewId: 'crew', day: '2026-11-07' }), { code: 'MAINTENANCE_NOT_LOADED' })
  for (const id of ['R1', 'R2']) run('record-intake', { kind: 'repair', id, trade: 'plumbing', evidenceRef: 'repair:1' })
  run('record-intake', { kind: 'crew', id: 'crew', trade: 'plumbing', dailyCapacity: 1, evidenceRef: 'roster:1' })
  assert.throws(() => run('maintenance-schedule', { requestId: 'R1', crewId: 'crew', day: '2026-11-05' }), { code: 'REFUSED' })
  assert.equal(run('maintenance-schedule', { requestId: 'R1', crewId: 'crew', day: '2026-11-07' }).kind, 'maintenance-scheduled')
  assert.throws(() => run('maintenance-schedule', { requestId: 'R1', crewId: 'crew', day: '2026-11-07' }), { code: 'ALREADY_SCHEDULED' })
  assert.throws(() => run('maintenance-schedule', { requestId: 'R2', crewId: 'crew', day: '2026-11-07' }), { code: 'REFUSED' })
  assert.equal(tables.maintenanceRequests[0].status, 'scheduled')
})
test('a student saves a ranked housing preference as a request, with purpose, consent for an accessible-room need, and withdraws it', () => {
  let tables = {}
  const owner = createHousingDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    tables = { ...tables, ...answer.tables }; return answer.result
  } }) })
  const run = (payload, subject = 'S1') => owner.actionHandlers['highered.housing.housing-preference']({ payload, subject, actor: { id: subject } })
  const base = { purpose: 'housing-assignment-request', sleep: 'early', guests: 'rarely', cleanliness: 4, smokes: false, residenceRanks: ['oak', 'elm'] }
  assert.throws(() => run({ ...base, purpose: undefined }), { code: 'PURPOSE_REQUIRED' })
  assert.throws(() => run({ ...base, sleep: 'never' }), { code: 'PREFERENCE_INVALID' })
  assert.throws(() => run({ ...base, residenceRanks: ['a', 'b', 'c', 'd'] }), { code: 'PREFERENCE_INVALID' })
  assert.throws(() => run({ ...base, residenceRanks: ['a', 'a'] }), { code: 'PREFERENCE_INVALID' })
  assert.throws(() => run({ ...base, needsAccessibleRoom: true }), { code: 'CONSENT_REQUIRED' })
  assert.equal(tables.housingPreferenceRequests, undefined)
  const saved = run({ ...base, needsAccessibleRoom: true, accessibleRoomConsent: true })
  assert.equal(saved.evidenceRef, 'housing-preference:S1:2026-11-06T12:00:00.000Z')
  assert.equal(tables.housingPreferenceRequests[0].needsAccessibleRoom, true)
  run(base)
  assert.equal(tables.housingPreferenceRequests.length, 1)
  assert.equal(tables.housingPreferenceRequests[0].needsAccessibleRoom, false)
  assert.equal(tables.housingAssignments, undefined)
  assert.equal(tables.roommatePreferences, undefined)
  assert.throws(() => run({ withdraw: true }, 'S2'), { code: 'PREFERENCE_NOT_FOUND' })
  assert.equal(run({ withdraw: true }).status, 'withdrawn')
  assert.equal(tables.housingPreferenceRequests[0].status, 'withdrawn')
})

test('8.46.5 the housing request read returns the student\'s own saved request only', () => {
  let tables = {}
  const owner = createHousingDecisionOwner({ createStore: () => ({ tables: () => tables, execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    tables = { ...tables, ...answer.tables }; return answer.result
  } }) })
  const read = owner.readHandlers['highered.housing.housing-request']
  const run = (payload, subject) => owner.actionHandlers['highered.housing.housing-preference']({ payload, subject, actor: { id: subject } })
  assert.deepEqual(read({ subject: 'S1' }), { found: false, message: 'No housing request is on file.' })
  run({ purpose: 'housing-assignment-request', sleep: 'early', guests: 'rarely', cleanliness: 4, smokes: false, residenceRanks: ['oak', 'elm'] }, 'S1')
  const own = read({ subject: 'S1' })
  assert.deepEqual({ found: own.found, status: own.status, ranks: own.residenceRanks, sleep: own.sleep, smokes: own.smokes }, { found: true, status: 'requested', ranks: ['oak', 'elm'], sleep: 'early', smokes: false })
  assert.equal('studentId' in own, false)
  assert.equal(read({ subject: 'S2' }).found, false, 'another student sees nothing of it')
  run({ withdraw: true }, 'S1')
  assert.equal(read({ subject: 'S1' }).status, 'withdrawn')
})
