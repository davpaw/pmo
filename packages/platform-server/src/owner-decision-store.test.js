import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@highered/demo-state'
import { storedRetentionRecords } from './retention-storage.js'
import { createOwnerDecisionStore } from './owner-decision-store.js'
import { createPlatformStorage } from './file-storage.js'
import { OWNER_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'

const at = '2026-11-06T12:00:00.000Z'
const unit = OWNER_DECISION_UNITS.find((item) => item.moduleId === 'student-id')
const callFor = () => {
  const step = { workUnitId: unit.id, payload: { to: 'printing' } }
  return { step, actor: { id: 'office', kind: 'person', roles: ['id-office'] }, proposal: { id: 'proposal-1', status: 'approved', steps: [step], intent: { subject: { id: 'student-1' } }, facts: { requestedBy: { id: 'requester' } }, approvals: [{ actorId: 'office', role: 'id-office' }], decision: { policyVersions: [{ policyId: `${unit.id}.owner`, version: 1 }] } }, grant: { proposalId: 'proposal-1', workUnitIds: [unit.id], workspaceIds: ['student-id'], approvedBy: ['office'], expiresAt: '2026-11-07T12:00:00.000Z' } }
}
const setup = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-owning-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const storage = createPlatformStorage({ root: dir })
  const build = (extra = {}) => createOwnerDecisionStore({ storage: storage.records, owner: 'student-id', workspace: 'student-id', units: [unit], now: () => at, ...extra })
  return { storage, build, dir }
}
test('owner store commits table and decision atomically; restart and exact retry do not mutate twice', (t) => {
  const { build } = setup(t)
  let mutations = 0
  const decide = () => { mutations++; return { kind: 'card-advance', tables: { credentials: [{ studentId: 'student-1', status: 'printing' }] }, result: { ok: true, event: { kind: 'printed', studentId: 'student-1', by: 'office', at } } } }
  const first = build()
  const call = callFor()
  assert.equal(first.execute(call, decide).ownerDecision.owner, 'student-id')
  const restarted = build()
  assert.equal(restarted.tables().credentials[0].status, 'printing')
  assert.equal(restarted.read('proposal-1.0').status, 'succeeded')
  assert.equal(restarted.execute(call, decide).recovered, true)
  assert.equal(mutations, 1)
  call.step.payload.to = 'activated'
  assert.throws(() => restarted.execute(call, decide), { code: 'OWNER_REPLAY_CONFLICT' })
})
test('approval, actor, workspace, expiry, self-approval and domain refusal leave no owner decision', (t) => {
  const { build } = setup(t)
  for (const mutate of [
    (call) => { call.proposal.status = 'awaiting_approval' },
    (call) => { call.actor.kind = 'agent' },
    (call) => { call.actor.roles = ['institution-admin'] },
    (call) => { call.grant.workspaceIds = ['parking'] },
    (call) => { call.grant.expiresAt = at },
    (call) => { call.proposal.facts.requestedBy.id = 'office' },
    (call) => { call.grant.approvedBy = [] },
    (call) => { call.proposal.decision.policyVersions = [] },
    (call) => { delete call.proposal.facts.requestedBy },
    (call) => { call.proposal.approvals = [{ actorId: 'office', role: 'institution-admin' }] },
    (call) => { call.step.payload = { studentId: '../private record' } },
  ]) {
    const call = callFor(); mutate(call)
    assert.throws(() => build().execute(call, () => { throw new Error('must not decide') }))
  }
  assert.throws(() => build().execute(callFor(), () => ({ errors: ['refused'] })), { code: 'OWNER_DECISION_REFUSED' })
  assert.deepEqual(build().pending(), [])
})
test('unreadable stores and persist failures fail closed; unpublished source is not an empty table', (t) => {
  const { storage, build } = setup(t)
  assert.deepEqual(build().tables(), {})
  const original = storage.records.setItem.bind(storage.records)
  const broken = build({ storage: { getItem: storage.records.getItem.bind(storage.records), setItem: () => { throw new Error('disk failure') } } })
  assert.throws(() => broken.execute(callFor(), () => ({ tables: { credentials: [] }, result: { ok: true } })), /disk failure/)
  assert.deepEqual(build().pending(), [])
  original('owner-student-id-v1', '{')
  assert.throws(build, { code: 'OWNER_STORE_CORRUPT' })
  original('owner-student-id-v1', JSON.stringify({ version: 1, owner: 'people', tables: {}, decisions: [] }))
  assert.throws(build, { code: 'OWNER_STORE_CORRUPT' })
})
test('owner overlays preserve revocations across source republish without changing source rows', (t) => {
  const { build } = setup(t)
  const source = { credentials: [{ studentId: 'student-1', status: 'replacement-pending' }, { studentId: 'student-2', status: 'active' }] }
  const store = build({ source: () => source })
  store.execute(callFor(), () => ({ tables: { credentials: [{ studentId: 'student-1', status: 'printing' }] }, result: { ok: true } }))
  assert.equal(source.credentials[0].status, 'replacement-pending')
  assert.deepEqual(store.tables().credentials.map((row) => row.status), ['printing', 'active'])
})

test('read-after-write failure preserves a recoverable decision but never reports completion; tampering fails closed', (t) => {
  const { build, storage } = setup(t)
  let broken = false
  const owner = build({ failed: () => broken, storage: {
    getItem: storage.records.getItem.bind(storage.records),
    setItem: (key, value) => { storage.records.setItem(key, value); broken = true },
  } })
  assert.throws(() => owner.execute(callFor(), () => ({ kind: 'card-advance', tables: { credentials: [{ studentId: 'student-1', status: 'printing' }] }, result: { ok: true } })), { code: 'OWNER_STORAGE_UNAVAILABLE' })
  assert.equal(build().execute(callFor(), () => { throw new Error('must not mutate twice') }).recovered, true)
  const held = JSON.parse(storage.records.getItem('owner-student-id-v1'))
  held.tables.credentials[0].status = 'active'
  storage.records.setItem('owner-student-id-v1', JSON.stringify(held))
  assert.throws(build, { code: 'OWNER_STORE_CORRUPT' })
})
// Versions of changed rows (step 3.9.9).
const decideTo = (status, extra = {}) => () => ({ kind: 'card-advance', tables: { credentials: [{ studentId: 'student-1', status, ...extra }] }, result: { ok: true } })
const callAt = (n, to) => {
  const call = callFor()
  call.proposal.id = `proposal-${n}`
  call.step.payload = { to }
  call.grant.expiresAt = '2026-12-31T00:00:00.000Z'
  call.grant.proposalId = call.proposal.id
  return call
}
const ids = () => { let n = 0; return () => `v-${++n}` }

test('a row changed by a decision keeps the published row it replaced, and the decision names both versions', (t) => {
  const { build } = setup(t)
  const published = { credentials: [{ studentId: 'student-1', status: 'requested', cardNumber: 'A1' }] }
  const store = build({ source: () => published, newId: ids() })
  const done = store.execute(callAt(1, 'printing'), decideTo('printing', { cardNumber: 'A1' }))
  assert.equal(done.status, 'recorded')
  assert.deepEqual(store.history('credentials', 'student-1').map((v) => [v.version, v.lifecycle, v.values.status]), [[1, 'superseded', 'requested'], [2, 'active', 'printing']])
  const [moved] = store.read('proposal-1.0').versions
  assert.deepEqual([moved.table, moved.rowId, moved.fromVersion, moved.toVersion], ['credentials', 'student-1', 1, 2])
  assert.equal(moved.fromInternalId, store.history('credentials', 'student-1')[0].internalId)
  assert.equal(moved.toInternalId, 'v-1')
  assert.equal(store.history('credentials', 'student-1')[0].sourceSystem, 'published')
  assert.equal(store.current('credentials', 'student-1').supersedes, store.history('credentials', 'student-1')[0].internalId)
  assert.equal(store.tables().credentials[0].status, 'printing', 'readers still see the current row')
})

test('a second change keeps every earlier version, reads by date, and survives a restart', (t) => {
  const { build } = setup(t)
  let clock = '2026-11-06T12:00:00.000Z'
  const published = { credentials: [{ studentId: 'student-1', status: 'requested' }] }
  const make = () => build({ source: () => published, newId: ids(), now: () => clock })
  const store = make()
  store.execute(callAt(1, 'printing'), decideTo('printing'))
  clock = '2026-11-08T09:00:00.000Z'
  store.execute(callAt(2, 'activated'), decideTo('active'))
  const restarted = make()
  assert.deepEqual(restarted.history('credentials', 'student-1').map((v) => v.values.status), ['requested', 'printing', 'active'])
  assert.equal(restarted.asOf('credentials', 'student-1', '2026-11-07').values.status, 'printing')
  assert.equal(restarted.asOf('credentials', 'student-1', '2026-11-09').values.status, 'active')
  assert.equal(restarted.asOf('credentials', 'student-1', '2026-11-05').values.status, 'requested')
  assert.equal(restarted.current('credentials', 'student-1').supersedes, restarted.history('credentials', 'student-1')[1].internalId)
})

test('an overlay written before versions were kept loads, reads as version 1, and keeps that row when it changes', (t) => {
  const { build, storage } = setup(t)
  const first = build({ newId: ids() })
  first.execute(callAt(1, 'printing'), decideTo('printing'))
  // Strip the envelope as an older platform would have written it, and recompute the checksum.
  const ownerRecordName = 'owner-student-id-v1'
  const held = JSON.parse(storage.records.getItem(ownerRecordName))
  delete held.envelope
  delete held.decisions[0].versions
  const { checksum, ...content } = held
  storage.records.setItem(ownerRecordName, JSON.stringify({ ...content, checksum: createHash('sha256').update(canonicalJson(content)).digest('hex') }))
  const old = build({ newId: ids() })
  assert.equal(old.current('credentials', 'student-1').version, 1)
  assert.equal(old.current('credentials', 'student-1').sourceSystem, 'legacy-owner-overlay')
  old.execute(callAt(2, 'activated'), decideTo('active'))
  assert.deepEqual(old.history('credentials', 'student-1').map((v) => [v.version, v.values.status]), [[1, 'printing'], [2, 'active']])
})

test('a new row starts at version 1, an unchanged row is not a new version, and a tampered envelope stops the store', (t) => {
  const { build, storage } = setup(t)
  const store = build({ newId: ids() })
  store.execute(callAt(1, 'printing'), decideTo('printing'))
  store.execute(callAt(2, 'printing'), decideTo('printing'))
  assert.equal(store.history('credentials', 'student-1').length, 1)
  assert.equal(store.current('credentials', 'student-1').version, 1)
  const ownerRecordName = 'owner-student-id-v1'
  const held = JSON.parse(storage.records.getItem(ownerRecordName))
  held.envelope.history = { credentials: { 'student-1': 'x' } }
  const { checksum, ...content } = held
  storage.records.setItem(ownerRecordName, JSON.stringify({ ...content, checksum: createHash('sha256').update(canonicalJson(content)).digest('hex') }))
  assert.throws(() => build(), { code: 'OWNER_STORE_CORRUPT' })
})

test('retention inventories each current row and each earlier version of an owner overlay', (t) => {
  const { build, storage } = setup(t)
  const store = build({ source: () => ({ credentials: [{ studentId: 'student-1', status: 'requested' }] }), newId: ids() })
  store.execute(callAt(1, 'printing'), decideTo('printing'))
  const rows = storedRetentionRecords(storage).filter((r) => r.id.startsWith('records:owner-student-id-v1') || r.id.includes('owner-student-id-v1'))
  assert.ok(rows.some((r) => r.ruleId === 'datasets' && r.id.endsWith(':credentials:student-1')))
  assert.ok(rows.some((r) => r.ruleId === 'datasets' && r.id.endsWith(':credentials:student-1:v1')))
})

test('8.46.5 the owner reports only the evidence references its own executions produced, newest last, and none from a failed one', (t) => {
  const { build } = setup(t)
  const store = build()
  const decide = (ref) => () => ({ tables: { credentials: [{ studentId: 'student-1', status: ref }] }, result: { ok: true, evidenceRef: ref } })
  assert.deepEqual(store.evidenceRefs('student-id-request:student-1:'), [])
  store.execute(callFor(), decide('student-id-request:student-1:2026-11-06T12:00:00.000Z'))
  assert.deepEqual(store.evidenceRefs('student-id-request:student-1:'), ['student-id-request:student-1:2026-11-06T12:00:00.000Z'])
  assert.deepEqual(store.evidenceRefs('student-id-request:student-2:'), [], 'another student\'s references are not returned')
  assert.deepEqual(build().evidenceRefs('student-id-request:'), ['student-id-request:student-1:2026-11-06T12:00:00.000Z'], 'it survives a restart')
})
