import test from 'node:test'
import assert from 'node:assert/strict'
import { createComplianceRecords, createComplianceActionRecords, createComplianceActionHandlers, COMPLIANCE_ACTION_WORK_UNITS } from './index.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
const NOW = '2026-12-05T12:00:00Z'
const storage = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), withLock: (_key, run) => run() } }
const context = id => {
 const payload = id.endsWith('.consent') ? { action: 'grant', scopes: ['records:review'] } : id.endsWith('.evidence-export') ? { kind: 'audit', range: { from: '2026-01-01T00:00:00Z', to: '2026-12-31T23:59:59Z' } } : { summary: 'PRIVATE INCIDENT CANARY', action: 'report' }
 const step = { workUnitId: id, payload }
 return { proposal: { id: 'proposal-' + id, status: 'approved', expiresAt: '2026-12-06T00:00:00Z', intent: { subject: { id: 'person-1' } }, steps: [step], decision: { executable: true, policyVersions: [{ policyId: 'reviewed-policy', version: 2 }] }, approvals: [{ actorId: 'independent-reviewer', role: 'reviewer', rationale: 'PRIVATE RATIONALE' }] }, step, actor: { id: 'executor' }, grant: { proposalId: 'proposal-' + id, workUnitIds: [id], expiresAt: '2026-12-05T13:00:00Z' } }
}
const fixture = (backing = storage(), audit = () => {}) => {
 const records = createComplianceActionRecords({ storage: backing }), legal = createComplianceRecords({ storage: backing, now: () => NOW }), scopes = new Map()
 const consent = { scopesFor: id => [...(scopes.get(id) || [])], set: (id, next) => { const before = scopes.get(id) || []; scopes.set(id, [...next]); return { granted: next.filter(scope => !before.includes(scope)), withdrawn: before.filter(scope => !next.includes(scope)) } } }
 const handlers = createComplianceActionHandlers({ records, complianceRecords: legal, context: () => ({ consent, audit: { append: () => {} }, service: { completion: () => [] } }), audit, now: () => NOW })
 return { records, legal, consent, handlers, backing }
}
test('every beta unit applies its declared effect once: consent, prepared evidence or an incident handoff', () => {
 assert.deepEqual([...COMPLIANCE_ACTION_WORK_UNITS].sort(), GW_MCP_WORK_UNIT_REGISTRY.filter(unit => unit.moduleId === 'compliance' && unit.effect === 'propose').map(unit => unit.id).sort())
 const events = [], f = fixture(storage(), event => events.push(event))
 for (const id of COMPLIANCE_ACTION_WORK_UNITS) {
  const input = context(id), result = f.handlers[id](input)
  assert.deepEqual(result.policyVersions, input.proposal.decision.policyVersions)
  assert.deepEqual(result.approvedBy, [{ actorId: 'independent-reviewer', role: 'reviewer' }])
  assert.throws(() => f.handlers[id](input), { code: 'ALREADY_EXECUTED' })
  assert.throws(() => fixture(f.backing).handlers[id](input), { code: 'ALREADY_EXECUTED' })
  if (id.endsWith('.consent')) assert.deepEqual(f.consent.scopesFor('person-1'), ['records:review'])
  if (id.endsWith('.evidence-export')) { assert.equal(result.status, 'prepared'); assert.ok(result.artifact); assert.doesNotMatch(JSON.stringify(result.artifact), /PRIVATE|person-1/) }
  if (id.endsWith('.incident')) assert.equal(result.outcome, 'approved_for_handoff')
 }
 assert.equal(f.records.read().length, 3)
 assert.ok([...f.backing.map.keys()].every(key => key.startsWith('compliance-')))
 assert.doesNotMatch(JSON.stringify(events), /PRIVATE INCIDENT CANARY|PRIVATE RATIONALE/)
})
test('unapproved, expired, foreign-step and wrong-grant calls cannot mutate consent or compliance records', () => {
 const f = fixture(), id = COMPLIANCE_ACTION_WORK_UNITS[0]
 for (const change of [input => { input.proposal.status = 'awaiting_approval' }, input => { input.proposal.decision.executable = false }, input => { input.proposal.approvals = [] }, input => { input.grant.expiresAt = '2026-12-04T00:00:00Z' }, input => { input.proposal.expiresAt = '2026-12-04T00:00:00Z' }, input => { input.grant.proposalId = 'other' }, input => { input.grant.workUnitIds = [] }, input => { delete input.grant }, input => { input.step = { ...input.step } }]) {
  const input = context(id); change(input); assert.throws(() => f.handlers[id](input))
 }
 assert.equal(f.records.read().length, 0); assert.deepEqual(f.consent.scopesFor('person-1'), [])
})
test('audit or unreadable receipt failures stop before an effect, and a new approved withdrawal takes effect', () => {
 const f = fixture(storage(), () => { throw Error('audit unavailable') }), id = COMPLIANCE_ACTION_WORK_UNITS[0]
 assert.throws(() => f.handlers[id](context(id)), /audit unavailable/); assert.equal(f.records.read().length, 0)
 assert.deepEqual(f.consent.scopesFor('person-1'), [])
 const backing = storage(); backing.setItem('compliance-actions-v1', '{bad')
 assert.throws(() => createComplianceActionRecords({ storage: backing }), { code: 'ACTION_STORE_UNREADABLE' })
 const live = fixture(); live.handlers[id](context(id))
 const withdraw = context(id); withdraw.proposal.id = withdraw.grant.proposalId = 'withdrawal-1'; withdraw.step.payload.action = 'withdraw'
 live.handlers[id](withdraw); assert.deepEqual(live.consent.scopesFor('person-1'), [])
})
