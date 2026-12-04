import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { ACTORS, createHarness } from './test-harness.js'

/**
 * Regression tests for the findings of the platform API security review (step 7.4.2, THREAT-MODEL.md). Each test fails
 * on the code as it stood before the fix it names.
 */

// A student worker: a student who also holds a staff role in another office. And caseload staff with no assignment.
// (Each test file runs in its own process, so adding to the shared actor list touches no other file.)
ACTORS.push(
  { id: 'worker-1', roles: ['student', 'parking-manager'] },
  { id: 'health-2', roles: ['health-staff'] },
  { id: 'coach-2', roles: ['support-coach'] },
  { id: 'registrar-student-1', roles: ['registrar', 'student'] },
)

const REASON = 'Answering a question about a parking permit'
const readUnits = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.effect === 'read')
const harness = () => createHarness({ apiOptions: { readHandlers: Object.fromEntries(readUnits.map((unit) => [unit.id, () => ({ ok: true })])) } })
const unitIn = (workspaceId, effect = 'read') => GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.workspaceId === workspaceId && (effect === 'read' ? unit.effect === 'read' : unit.effect !== 'read'))

test('F1 roles are not pooled: a student worker reaches only their own record in a workspace their staff role does not work in', async () => {
  const h = harness()
  for (const workspaceId of ['finances', 'registration', 'enrollment', 'academics', 'admissions']) {
    const unit = unitIn(workspaceId)
    const other = await h.call('worker-1', 'GET', unit.api.path, { query: { subject: 'student-1', accessReason: REASON } })
    assert.equal(other.status, 403, `${workspaceId}: ${JSON.stringify(other.body)}`)
    assert.equal(other.body.error.code, 'CROSS_SUBJECT_DENIED')
    // Their own record is still theirs to read through the student role.
    assert.equal((await h.call('worker-1', 'GET', unit.api.path)).status, 200, workspaceId)
  }
  // Nor can they put a request on another student's account.
  const payment = unitIn('finances', 'write')
  const proposed = await h.call('worker-1', payment.api.method, payment.api.path, { body: { subject: 'student-1', accessReason: REASON } })
  assert.equal(proposed.status, 403, JSON.stringify(proposed.body))
  assert.equal(h.api.proposals.list().length, 0)
  // The refusal is recorded against the caller, and no cross-subject access was logged.
  const types = h.api.audit.entries().map((entry) => entry.event.type)
  assert.ok(types.includes('access.denied'))
  assert.ok(!types.includes('access.cross_subject'))
})

test('F1 the staff role still works where it does: an office role keeps its reach in its own workspace', async () => {
  const h = harness()
  const parking = unitIn('parking')
  assert.ok(parking, 'parking has a read unit')
  const read = await h.call('worker-1', 'GET', parking.api.path, { query: { subject: 'student-1', accessReason: REASON } })
  assert.equal(read.status, 200, JSON.stringify(read.body))
  // A single-role office keeps working across the student body, as before.
  const finances = unitIn('finances')
  assert.equal((await h.call('accounts-1', 'GET', finances.api.path, { query: { subject: 'student-1', accessReason: REASON } })).status, 200)
})

test('F2 a registrar cannot correct their own legal record', async () => {
  const h = harness()
  h.api.profiles.importRecord('registrar-student-1', { names: { legal: { full: 'Pat Original' } } }, { actor: { id: 'sis-import', kind: 'system' }, seedKind: 'student', expectedVersion: 0 })
  const own = await h.call('registrar-student-1', 'PUT', '/v1/platform/profiles/registrar-student-1/legal', { body: { changes: { names: { legal: { full: 'Pat Changed' } } }, expectedVersion: 1, evidenceRef: 'case-1' } })
  assert.equal(own.status, 403, JSON.stringify(own.body))
  assert.equal(own.body.error.code, 'SEPARATION_OF_DUTIES')
  assert.equal(h.api.profiles.self('registrar-student-1').profile.names.legal.full, 'Pat Original')
  // Another registrar still corrects it.
  const office = await h.call('registrar-1', 'PUT', '/v1/platform/profiles/registrar-student-1/legal', { body: { changes: { names: { legal: { full: 'Pat Changed' } } }, expectedVersion: 1, evidenceRef: 'case-1' } })
  assert.equal(office.status, 200, JSON.stringify(office.body))
})

test('F3 a profile view refused for its context leaves no access entry in the student\'s log', async () => {
  const h = harness()
  h.api.profiles.importRecord('student-1', { names: { legal: { full: 'Sam Legal' } } }, { actor: { id: 'sis-import', kind: 'system' }, seedKind: 'student', expectedVersion: 0 })
  const refused = await h.call('advisor-1', 'GET', '/v1/platform/profiles/student-1', { query: { accessReason: 'Academic advising', context: 'transcript' } })
  assert.equal(refused.status, 403)
  const bad = await h.call('advisor-1', 'GET', '/v1/platform/profiles/student-1', { query: { accessReason: 'Academic advising', context: 'made-up' } })
  assert.equal(bad.status, 400)
  const log = await h.call('student-1', 'GET', '/v1/platform/access-log')
  assert.deepEqual(log.body.accesses, [])
  // An allowed view is still logged.
  assert.equal((await h.call('advisor-1', 'GET', '/v1/platform/profiles/student-1', { query: { accessReason: 'Academic advising' } })).status, 200)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/access-log')).body.accesses.length, 1)
})

test('F4 a caseload role sees and decides a protected-workspace request only for a student assigned to it', async () => {
  const h = harness()
  h.api.consent.set('student-1', ['student-health:agent'])
  const health = await h.call('student-1', 'POST', '/v1/student-health/appointment-request', { body: { utterance: 'I would like an appointment' } })
  const support = await h.call('student-1', 'POST', '/v1/support/service-request', { body: {} })
  assert.equal(health.status, 202, JSON.stringify(health.body))
  assert.equal(support.status, 202, JSON.stringify(support.body))
  for (const [who, made] of [['health-2', health], ['coach-2', support]]) {
    const id = made.body.proposal.id
    assert.deepEqual((await h.call(who, 'GET', '/v1/platform/proposals')).body.proposals, [], who)
    assert.equal((await h.call(who, 'GET', `/v1/platform/proposals/${id}`)).status, 404, who)
    assert.equal((await h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Looks fine to me.' } })).status, 404, who)
    assert.equal((await h.call(who, 'POST', `/v1/platform/proposals/${id}/reject`, { body: { rationale: 'Not today.' } })).status, 404, who)
  }
  // The assigned clinician and coach still see the request and may decide it.
  for (const [who, made] of [['health-1', health], ['coach-1', support]]) {
    const id = made.body.proposal.id
    assert.equal((await h.call(who, 'GET', `/v1/platform/proposals/${id}`)).status, 200, who)
    assert.equal((await h.call(who, 'GET', '/v1/platform/proposals')).body.proposals.length, 1, who)
  }
  const approved = await h.call('health-1', 'POST', `/v1/platform/proposals/${health.body.proposal.id}/approve`, { body: { rationale: 'Booked for next week.' } })
  assert.equal(approved.status, 200, JSON.stringify(approved.body))
})
