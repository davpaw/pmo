import test from 'node:test'
import assert from 'node:assert/strict'
import { createReportActionRecords, createReportActionHandlers, REPORT_ACTION_WORK_UNITS } from './index.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
const NOW = '2026-12-05T12:00:00Z'
const storage = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), withLock: (_key, run) => run() } }
const call = id => { const step = { workUnitId: id, payload: { reportId: 'report-1', version: 1 } }; return { proposal: { id: 'proposal-' + id, status: 'approved', expiresAt: '2026-12-06T00:00:00Z', intent: { subject: { id: 'subscriber' } }, steps: [step], decision: { executable: true, policyVersions: [{ policyId: 'reports-policy', version: 2 }] }, approvals: [{ actorId: 'steward', role: 'data-steward', rationale: 'PRIVATE RATIONALE' }] }, step, actor: { id: 'executor' }, grant: { proposalId: 'proposal-' + id, workUnitIds: [id], expiresAt: '2026-12-05T13:00:00Z' } } }
const fixture = (backing = storage()) => {
 const writes = [], events = []
 const host = Object.fromEntries(['publish', 'subscribe', 'unsubscribe'].map(method => [method, args => { writes.push({ method, args }); return { ok: true } }]))
 host.get = () => ({ ok: true, report: { id: 'report-1', version: 1, state: 'published' } })
 host.published = () => [{ id: 'report-1', version: 1, intact: true }]
 host.runNow = args => { writes.push({ method: 'runNow', args }); return { ok: true, rows: [{ building: 'Science', count: null, suppressed: true }] } }
 const records = createReportActionRecords({ storage: backing })
 const handlers = createReportActionHandlers({ host, records, audit: event => events.push(event), now: () => NOW })
 return { host, records, handlers, writes, events, backing }
}
test('all owned report units execute once with durable receipts, policy versions and safe audit metadata', () => {
 assert.deepEqual([...REPORT_ACTION_WORK_UNITS].sort(), GW_MCP_WORK_UNIT_REGISTRY.filter(unit => unit.moduleId === 'reports' && unit.effect === 'propose').map(unit => unit.id).sort())
 const f = fixture()
 for (const id of REPORT_ACTION_WORK_UNITS) {
  const input = call(id), answer = f.handlers[id](input)
  assert.deepEqual(answer.policyVersions, input.proposal.decision.policyVersions)
  assert.deepEqual(answer.approvedBy, [{ actorId: 'steward', role: 'data-steward' }])
  assert.throws(() => f.handlers[id](input), { code: 'ALREADY_EXECUTED' })
  assert.throws(() => fixture(f.backing).handlers[id](input), { code: 'ALREADY_EXECUTED' })
 }
 assert.deepEqual(f.writes.map(write => write.method), ['publish', 'runNow', 'subscribe'])
 assert.deepEqual([...f.backing.map.keys()], ['reports-actions-v1'])
 assert.doesNotMatch(JSON.stringify(f.events), /PRIVATE RATIONALE/)
})
test('a report subscription can be withdrawn, with its own receipt and the server subject', () => {
 const f = fixture(), input = call(REPORT_ACTION_WORK_UNITS.find(id => id.endsWith('.report-subscription'))); input.step.payload.action = 'unsubscribe'
 assert.equal(f.handlers[input.step.workUnitId](input).status, 'unsubscribed')
 assert.equal(f.writes[0].args.subscriber, 'subscriber')
})
test('unapproved, expired, mismatched grants or a missing publishing steward cannot touch reports', () => {
 const f = fixture(), id = REPORT_ACTION_WORK_UNITS[0]
 for (const mutate of [input => { input.proposal.status = 'awaiting_approval' }, input => { input.proposal.decision.executable = false }, input => { input.proposal.approvals = [] }, input => { input.grant.expiresAt = '2026-12-04T00:00:00Z' }, input => { input.proposal.expiresAt = '2026-12-04T00:00:00Z' }, input => { input.grant.proposalId = 'foreign' }, input => { input.grant.workUnitIds = [] }, input => { delete input.grant }, input => { input.step = { ...input.step } }]) {
  const input = call(id); mutate(input); assert.throws(() => f.handlers[id](input))
 }
 assert.equal(f.writes.length, 0); assert.equal(f.records.read().length, 0)
})
test('an interrupted receipt completion blocks replay across restart after the owner changed a report', () => {
 const backing = storage(), set = backing.setItem; let writes = 0
 backing.setItem = (key, value) => { if (++writes === 2) throw Error('disk unavailable'); return set(key, value) }
 const f = fixture(backing), input = call(REPORT_ACTION_WORK_UNITS[0])
 assert.throws(() => f.handlers[input.step.workUnitId](input), /disk unavailable/)
 assert.equal(f.writes.length, 1)
 assert.equal(f.records.read()[0].status, 'pending')
 assert.throws(() => fixture(backing).handlers[input.step.workUnitId](input), { code: 'EXECUTION_PENDING' })
})
test('audit failure and corrupt receipts fail closed without an owner mutation', () => {
 const f = fixture(), id = REPORT_ACTION_WORK_UNITS[0]
 const handlers = createReportActionHandlers({ host: f.host, records: f.records, audit: () => { throw Error('audit unavailable') }, now: () => NOW })
 assert.throws(() => handlers[id](call(id)), /audit unavailable/); assert.equal(f.writes.length, 0); assert.equal(f.records.read().length, 0)
 f.backing.setItem('reports-actions-v1', 'not JSON')
 assert.throws(() => createReportActionRecords({ storage: f.backing }), { code: 'ACTION_STORE_UNREADABLE' })
})
