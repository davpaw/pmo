import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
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