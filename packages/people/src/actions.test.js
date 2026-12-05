import test from 'node:test'
import assert from 'node:assert/strict'
import { createPeopleActionRecords, createPeopleActionHandlers, PEOPLE_ACTION_WORK_UNITS } from './index.js'
import { GW_MCP_WORK_UNIT_REGISTRY, OWNER_DECISION_UNITS } from '../../../src/contracts/gw-mcp-work-units.js'
const NOW = '2026-12-05T12:00:00Z'
const storage = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), withLock: (_key, run) => run() } }
const context = id => {
 const step = { workUnitId: id, payload: { summary: 'PRIVATE People CANARY', action: 'report' } }
 return { proposal: { id: 'proposal-' + id, status: 'approved', expiresAt: '2026-12-06T00:00:00Z', intent: { subject: { id: 'person-1' } }, steps: [step], decision: { executable: true, policyVersions: [{ policyId: 'reviewed-policy', version: 2 }] }, approvals: [{ actorId: 'independent-reviewer', role: 'reviewer', rationale: 'PRIVATE RATIONALE' }] }, step, actor: { id: 'executor' }, grant: { proposalId: 'proposal-' + id, workUnitIds: [id], expiresAt: '2026-12-05T13:00:00Z' } }
}
test('each owned beta unit records one audited handoff, survives restart and never touches another owner', () => {
 assert.deepEqual([...PEOPLE_ACTION_WORK_UNITS, ...OWNER_DECISION_UNITS.filter(unit => unit.moduleId === 'people').map(unit => unit.id)].sort(), GW_MCP_WORK_UNIT_REGISTRY.filter(unit => unit.moduleId === 'people' && unit.effect === 'propose').map(unit => unit.id).sort())
 const backing = storage(), records = createPeopleActionRecords({ storage: backing }), events = []
 const handlers = createPeopleActionHandlers({ records, audit: event => events.push(event), now: () => NOW })
 for (const id of PEOPLE_ACTION_WORK_UNITS) {
  const call = context(id), result = handlers[id](call)
  assert.equal(result.outcome, 'approved_for_handoff')
  assert.deepEqual(result.policyVersions, call.proposal.decision.policyVersions)
  assert.deepEqual(result.approvedBy, [{ actorId: 'independent-reviewer', role: 'reviewer' }])
  assert.throws(() => handlers[id](call), { code: 'ALREADY_EXECUTED' })
  const resumed = createPeopleActionHandlers({ records: createPeopleActionRecords({ storage: backing }), audit: () => {}, now: () => NOW })
  assert.throws(() => resumed[id](call), { code: 'ALREADY_EXECUTED' })
 }
 assert.equal(records.read().length, PEOPLE_ACTION_WORK_UNITS.length)
 assert.deepEqual([...backing.map.keys()], ['people-actions-v1'])
 assert.doesNotMatch(JSON.stringify(events), /PRIVATE People CANARY|PRIVATE RATIONALE/)
})
test('unapproved, expired, foreign-step and wrong-grant calls cannot record an owner decision', () => {
 const records = createPeopleActionRecords({ storage: storage() }), handlers = createPeopleActionHandlers({ records, audit: () => {}, now: () => NOW }), id = PEOPLE_ACTION_WORK_UNITS[0]
 for (const change of [call => { call.proposal.status = 'awaiting_approval' }, call => { call.proposal.decision.executable = false }, call => { call.proposal.approvals = [] }, call => { call.grant.expiresAt = '2026-12-04T00:00:00Z' }, call => { call.proposal.expiresAt = '2026-12-04T00:00:00Z' }, call => { call.grant.proposalId = 'other' }, call => { call.grant.workUnitIds = [] }, call => { delete call.grant }, call => { call.step = { ...call.step } }]) {
  const call = context(id); change(call); assert.throws(() => handlers[id](call))
 }
 assert.equal(records.read().length, 0)
})
test('an unavailable audit or unreadable receipt store fails closed before recording a decision', () => {
 const records = createPeopleActionRecords({ storage: storage() }), id = PEOPLE_ACTION_WORK_UNITS[0]
 const handlers = createPeopleActionHandlers({ records, audit: () => { throw Error('audit unavailable') }, now: () => NOW })
 assert.throws(() => handlers[id](context(id)), /audit unavailable/); assert.equal(records.read().length, 0)
 const backing = storage(); backing.setItem('people-actions-v1', '{bad')
 assert.throws(() => createPeopleActionRecords({ storage: backing }), { code: 'ACTION_STORE_UNREADABLE' })
})
