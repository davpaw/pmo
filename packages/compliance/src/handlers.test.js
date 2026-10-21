import assert from 'node:assert/strict'
import test from 'node:test'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { validateEvent } from '../../../src/contracts/event.js'
import {
  COMPLIANCE_WORK_UNITS, ComplianceExecutionError, complianceExecutionErrors, createComplianceExecutor, createComplianceReadHandlers,
} from './handlers.js'
import { createComplianceService } from './index.js'
import { createComplianceRecords } from './records.js'

const service = createComplianceService()
const NOW = '2026-10-21T10:00:00.000Z'

/** An approved proposal in the shape the proposal service returns. */
const approved = (workUnitId, payload, overrides = {}) => ({
  id: 'prop-1', intentId: 'intent-1', status: 'approved', decision: { executable: true },
  approvals: [{ actorId: 'registrar-1', role: 'registrar' }],
  intent: { subject: { id: 'stu-1' } },
  steps: [{ workUnitId, payload }],
  ...overrides,
})

const harness = () => {
  const events = []
  const audit = { append: ({ event }) => { events.push(event) } }
  const scopes = new Map()
  const consent = {
    scopesFor: (id) => [...(scopes.get(id) || [])],
    set: (id, next) => {
      const previous = new Set(scopes.get(id) || [])
      const list = [...new Set(next)].sort()
      scopes.set(id, list)
      return { granted: list.filter((scope) => !previous.has(scope)), withdrawn: [...previous].filter((scope) => !list.includes(scope)), scopes: list }
    },
  }
  const records = createComplianceRecords({ now: () => NOW })
  const execute = createComplianceExecutor({ records, consent, audit, service, now: () => NOW })
  return { events, records, consent, execute }
}

const disclose = { action: 'disclose', studentId: 'stu-1', recipient: 'State Scholarship Agency', purpose: 'Verify enrollment', records: ['enrollment'], basis: 'student-consent', consentScope: 'disclosure:scholarship' }

test('every compliance work unit has a handler', () => {
  const units = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.id.startsWith('highered.compliance.'))
  assert.deepEqual(units.map((unit) => unit.id).sort(), Object.values(COMPLIANCE_WORK_UNITS).sort())

  const reads = createComplianceReadHandlers(service)
  const executable = ['consent', 'incident', 'evidenceExport'].map((key) => COMPLIANCE_WORK_UNITS[key])
  for (const unit of units) {
    const hasRead = typeof reads[unit.id] === 'function'
    const isPropose = executable.includes(unit.id)
    assert.ok(hasRead || isPropose, `${unit.id} has no handler`)
    // Read units read; propose units are reachable only through the executor.
    assert.equal(hasRead, !isPropose, `${unit.id} is on the wrong side`)
  }
})

test('policy read finds a policy in effect and says so when there is none', () => {
  const policies = [
    { id: 'p.consent', title: 'Consent before disclosure', effect: 'require_approval', explanation: 'A student must consent.', effectiveFrom: '2026-01-01', effectiveUntil: null, appliesTo: { workUnitIds: ['highered.compliance.consent'] } },
    { id: 'p.old', title: 'Old consent rule', effect: 'allow', explanation: 'Retired.', effectiveFrom: '2020-01-01', effectiveUntil: '2021-01-01', appliesTo: { workUnitIds: [] } },
  ]
  const read = createComplianceReadHandlers(service, { policies, now: () => NOW })[COMPLIANCE_WORK_UNITS.policy]
  const found = read({ query: { q: 'consent' } })
  assert.deepEqual(found.policies.map((policy) => policy.id), ['p.consent'], 'an expired policy is not offered')
  assert.equal(read({ query: { workUnitId: 'highered.compliance.consent' } }).found, true)
  assert.equal(read({ query: { q: 'nothing like this' } }).found, false)
  assert.equal(createComplianceReadHandlers(service)[COMPLIANCE_WORK_UNITS.policy]({ query: {} }).found, true, 'the real policy set answers')
})

test('obligation read shows a person their own, and completion only to oversight roles', () => {
  const read = createComplianceReadHandlers(service)[COMPLIANCE_WORK_UNITS.obligation]
  const attestation = service.attestations()[0]
  const mine = read({ actor: { id: attestation.staffId, roles: ['staff'] }, subject: attestation.staffId })
  assert.equal(mine.found, true)
  assert.ok(mine.obligations.every((row) => row.obligationId))
  assert.equal(read({ actor: { id: 'nobody', roles: ['staff'] }, subject: 'nobody' }).found, false)

  const refused = read({ actor: { id: 'staff-1', roles: ['staff'] }, subject: 'staff-1', query: { view: 'completion' } })
  assert.equal(refused.refused, true)
  assert.equal(refused.obligations, undefined)

  const total = read({ actor: { id: 'aud-1', roles: ['auditor'] }, subject: 'aud-1', query: { view: 'completion' } })
  assert.equal(total.found, true)
  assert.ok(total.obligations.length > 0)
  assert.doesNotMatch(JSON.stringify(total), new RegExp(attestation.staffId), 'completion names no staff')
})

test('nothing runs without an approved proposal', () => {
  const { execute, records, events } = harness()
  const good = approved(COMPLIANCE_WORK_UNITS.consent, disclose)
  const cases = {
    'no proposal': undefined,
    drafted: { ...good, status: 'drafted' },
    awaiting: { ...good, status: 'awaiting_approval' },
    'already executed': { ...good, status: 'executed' },
    rejected: { ...good, status: 'rejected' },
    'not cleared by policy': { ...good, decision: { executable: false } },
    'no decision': { ...good, decision: null },
    'no approvals': { ...good, approvals: [] },
    'no subject': { ...good, intent: {} },
    'no steps': { ...good, steps: [] },
    'a step that is not compliance': { ...good, steps: [{ workUnitId: 'highered.finance.refund', payload: {} }] },
    'a read unit': { ...good, steps: [{ workUnitId: COMPLIANCE_WORK_UNITS.policy, payload: {} }] },
  }
  for (const [name, proposal] of Object.entries(cases)) {
    assert.throws(() => execute({ proposal }), ComplianceExecutionError, name)
    assert.ok(complianceExecutionErrors(proposal).length > 0, name)
  }
  assert.equal(records.counts().disclosures, 0)
  assert.equal(events.length, 0)
  assert.deepEqual(complianceExecutionErrors(good), [])
})

test('the executor needs records and an audit log to exist at all', () => {
  assert.throws(() => createComplianceExecutor({ audit: { append() {} } }), TypeError)
  assert.throws(() => createComplianceExecutor({ records: createComplianceRecords() }), /audit log/)
})

test('every disclosure writes a disclosure-log entry and an audit event', () => {
  const { execute, records, events } = harness()
  const result = execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, disclose) })

  assert.equal(result.steps[0].disclosureId, 'disc-00001')
  const [entry] = records.disclosuresFor('stu-1')
  assert.equal(entry.proposalId, 'prop-1')
  assert.deepEqual(entry.approvedBy, ['registrar-1'])

  assert.equal(events.length, 1)
  const [event] = events
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, 'compliance.disclosure_logged')
  assert.equal(event.causedBy.proposalId, 'prop-1')
  assert.deepEqual(event.entityRefs.map((ref) => ref.id), ['stu-1', 'disc-00001'])
  assert.deepEqual(event.payload.approvedBy, ['registrar-1'])
  assert.doesNotMatch(JSON.stringify(event), /State Scholarship Agency|Verify enrollment/, 'recipient and purpose stay in the log, not the event')
})

test('a disclosure that cannot be audited or logged is an error, not a silent success', () => {
  const records = createComplianceRecords({ now: () => NOW })
  const execute = createComplianceExecutor({ records, audit: { append() { throw new Error('audit unavailable') } }, service })
  assert.throws(() => execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, disclose) }), /audit unavailable/)

  const { execute: run } = harness()
  assert.throws(() => run({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, { ...disclose, recipient: '' }) }), /recipient/i)
})

test('a disclosure is about the person the proposal is about', () => {
  const { execute, records } = harness()
  assert.throws(() => execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, { ...disclose, studentId: 'stu-2' }) }), /different person/)
  assert.equal(records.counts().disclosures, 0)
})

test('grant and withdraw change consent through the consent store, and are audited', () => {
  const { execute, consent, events } = harness()
  const grant = execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, { action: 'grant', scopes: ['disclosure:scholarship', 'ai-context:schedule'] }) })
  assert.deepEqual(grant.steps[0].granted, ['ai-context:schedule', 'disclosure:scholarship'])
  assert.deepEqual(consent.scopesFor('stu-1'), ['ai-context:schedule', 'disclosure:scholarship'])

  execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, { action: 'withdraw', scopes: ['disclosure:scholarship'] }) })
  assert.deepEqual(consent.scopesFor('stu-1'), ['ai-context:schedule'])
  assert.deepEqual(events.map((event) => event.type), ['compliance.consent_recorded', 'compliance.consent_recorded'])
  assert.deepEqual(events[1].payload.withdrawn, ['disclosure:scholarship'])

  assert.throws(() => execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, { action: 'grant', scopes: [] }) }), /scopes/)
  assert.throws(() => execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, { action: 'erase' }) }), /grant, withdraw or disclose/)
})

test('an incident event carries no free text; a hold is placed and released', () => {
  const { execute, records, events } = harness()
  const summary = 'A transcript for Jordan Lee went to the wrong address.'
  const reported = execute({ proposal: approved(COMPLIANCE_WORK_UNITS.incident, { category: 'privacy', severity: 'high', summary, studentIds: ['stu-1'] }) })
  assert.equal(reported.steps[0].incidentId, 'inc-00001')
  assert.equal(records.incidents()[0].summary, summary)
  assert.equal(events[0].type, 'compliance.incident_opened')
  assert.doesNotMatch(JSON.stringify(events[0]), /Jordan|transcript for/i)

  const placed = execute({ proposal: approved(COMPLIANCE_WORK_UNITS.incident, { action: 'place_hold', recordClass: 'transcript', studentId: 'stu-1', reason: 'litigation' }) })
  assert.equal(records.isHeld({ recordClass: 'transcript', studentId: 'stu-1' }), true)
  execute({ proposal: approved(COMPLIANCE_WORK_UNITS.incident, { action: 'release_hold', holdId: placed.steps[0].holdId }) })
  assert.equal(records.isHeld({ recordClass: 'transcript', studentId: 'stu-1' }), false)
  assert.deepEqual(events.map((event) => event.type), ['compliance.incident_opened', 'compliance.hold_placed', 'compliance.hold_released'])

  assert.throws(() => execute({ proposal: approved(COMPLIANCE_WORK_UNITS.incident, { action: 'place_hold', recordClass: 'transcript', studentId: 'stu-2', reason: 'audit' }) }), /different person/)
})

test('an evidence export is a manifest of counts with no personal content', () => {
  const { execute, records, events } = harness()
  execute({ proposal: approved(COMPLIANCE_WORK_UNITS.consent, disclose) })
  execute({ proposal: approved(COMPLIANCE_WORK_UNITS.incident, { category: 'privacy', severity: 'low', summary: 'Jordan Lee saw another student record.', studentIds: ['stu-1'] }) })

  const result = execute({ proposal: approved(COMPLIANCE_WORK_UNITS.evidenceExport, { kind: 'accreditation-review', range: { from: '2026-10-01', to: '2026-10-31T23:59:59Z' } }) })
  const { manifest } = result.steps[0]
  assert.equal(manifest.disclosures, 1)
  assert.equal(manifest.incidents.total, 1)
  assert.equal(manifest.obligations.length, service.obligations().length)
  const text = JSON.stringify(result) + JSON.stringify(events.at(-1))
  assert.doesNotMatch(text, /stu-1|Jordan|Scholarship|Verify enrollment/)
  for (const row of service.attestations()) assert.ok(!text.includes(row.staffId), 'no staff id')
  assert.equal(records.exports().length, 1)
  assert.equal(events.at(-1).type, 'compliance.evidence_exported')

  assert.throws(() => execute({ proposal: approved(COMPLIANCE_WORK_UNITS.evidenceExport, { kind: 'x' }) }), /start of the range/)
})
