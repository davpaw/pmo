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