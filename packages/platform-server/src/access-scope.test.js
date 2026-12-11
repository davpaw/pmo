import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { PROTECTED_WORKSPACES, crossSubjectAccess } from './access-scope.js'
import { createAssignmentStore } from './assignment-store.js'
import { CROSS_SUBJECT_ROLES, WORKSPACE_ACCESS_BY_ROLE, scopesForRoles } from './auth.js'
import { ACTORS, createHarness } from './test-harness.js'

const REASON = 'Helping with a question the student raised'
const DISCLOSURE = '/v1/records/disclosure'
const DAY = 24 * 60 * 60 * 1000

const readUnits = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.effect === 'read')
const harness = (options = {}) => createHarness({
  ...options,
  apiOptions: { readHandlers: Object.fromEntries(readUnits.map((unit) => [unit.id, () => ({ ok: true })])), ...options.apiOptions },
})
const read = (h, who, unit, subject = 'student-1') => h.call(who, 'GET', unit.api.path, { query: { subject, accessReason: REASON } })
const firstRead = (workspaceId) => readUnits.find((unit) => unit.workspaceId === workspaceId)

// Who may read another student's record in each protected workspace, when the student is assigned to them.
const EXPECTED_READERS = {
  'student-health': ['health-1'],
  support: ['advisor-1', 'coach-1'],
  records: ['advisor-1', 'registrar-1'],
  'student-aid': ['aid-1'],
  'aid-eligibility': ['aid-1'],
  dorms: ['housing-1'],
  safety: ['safety-1'],
  'review-workspace': ['director-1', 'reader-1'],
}

test('every protected workspace names its roles, and the table covers them all', () => {
  assert.deepEqual(Object.keys(PROTECTED_WORKSPACES).sort(), Object.keys(EXPECTED_READERS).sort())
  for (const workspaceId of Object.keys(PROTECTED_WORKSPACES)) assert.ok(PROTECTED_WORKSPACES[workspaceId].length > 0, workspaceId)
})

test('every role against every protected workspace: only the named roles read another student, and only when assigned', async () => {
  const staff = ACTORS.filter((actor) => !actor.roles.includes('student') && !actor.roles.includes('proxy'))
  for (const workspaceId of Object.keys(PROTECTED_WORKSPACES)) {
    const h = harness() // a fresh server for each workspace keeps the request limits out of the way
    h.api.consent.set('student-1', ['student-health:agent'])
    const unit = firstRead(workspaceId)
    assert.ok(unit, `${workspaceId} has a read unit`)
    const allowed = []
    for (const actor of staff) {
      const response = await read(h, actor.id, unit)
      if (response.status === 200) allowed.push(actor.id)
      else assert.equal(response.status, 403, `${actor.id} on ${workspaceId}`)
    }
    assert.deepEqual(allowed.sort(), EXPECTED_READERS[workspaceId], workspaceId)
    // A student and a proxy never read another person's record here.
    assert.equal((await read(h, 'student-2', unit)).status, 403, workspaceId)
    assert.equal((await read(h, 'proxy-1', unit)).status, 403, workspaceId)
  }
})

test('the same matrix by role: assignment decides for caseload roles, and the workspace roles decide everywhere', () => {
  const roles = [...new Set([...Object.keys(WORKSPACE_ACCESS_BY_ROLE), 'student', 'auditor', 'service', 'policy-author', 'policy-reviewer', 'proxy'])]
  for (const workspaceId of Object.keys(PROTECTED_WORKSPACES)) {
    for (const role of roles) {
      const named = PROTECTED_WORKSPACES[workspaceId].includes(role)
      const caseload = ['advisor', 'support-coach', 'health-staff'].includes(role)
      const office = crossSubjectAccess({ roles: [role], workspaceId, assigned: false })
      const assigned = crossSubjectAccess({ roles: [role], workspaceId, assigned: true })
      const crossRole = CROSS_SUBJECT_ROLES.includes(role)
      assert.equal(assigned.allowed, named && crossRole, `${role} on ${workspaceId} when assigned`)
      assert.equal(office.allowed, named && crossRole && !caseload, `${role} on ${workspaceId} when not assigned`)
    }
  }
  // The administrator holds no cross-student reach in any protected workspace.
  for (const workspaceId of Object.keys(PROTECTED_WORKSPACES)) assert.equal(crossSubjectAccess({ roles: ['institution-admin'], workspaceId, assigned: true }).allowed, false, workspaceId)
})

test('a caseload role cannot read a student outside their assignment, and the refusal is audited', async () => {
  const h = harness()
  const unit = firstRead('records')
  assert.equal((await read(h, 'advisor-1', unit, 'student-1')).status, 200)
  const refused = await read(h, 'advisor-1', unit, 'student-3')
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'CROSS_SUBJECT_DENIED')
  const denied = h.api.audit.query({ type: 'access.denied' })
  assert.equal(denied.length, 1)
  assert.equal(denied[0].event.actor.id, 'advisor-1')
  assert.deepEqual(denied[0].event.payload, { workUnitId: unit.id, attemptedSubject: 'student-3', via: 'staff', code: 'NOT_ASSIGNED' })
  // Nothing was recorded as read for the refusal: one granted read, one refusal.
  assert.equal(h.api.audit.query({ type: 'access.cross_subject' }).length, 1)
  // The administrator is refused in a protected workspace and is audited.
  assert.equal((await read(h, 'admin-1', unit)).status, 403)
  assert.equal(h.api.audit.query({ type: 'access.denied' }).at(-1).event.payload.code, 'WORKSPACE_ROLE')
  // A successful read says on what basis it was made.
  const granted = h.api.audit.query({ type: 'access.cross_subject' })[0].event.payload
  assert.equal(granted.basis, 'assignment')
  assert.match(granted.assignmentId, /^asg-/)
})

test('with no assignments at all, caseload roles reach nobody, and office roles are unchanged', async () => {
  const h = harness({ assignments: [] })
  assert.equal((await read(h, 'advisor-1', firstRead('records'))).status, 403)
  assert.equal((await read(h, 'coach-1', firstRead('support'))).status, 403)
  assert.equal((await read(h, 'health-1', firstRead('student-health'))).status, 403)
  assert.equal((await read(h, 'registrar-1', firstRead('records'))).status, 200)
  assert.equal(h.api.audit.query({ type: 'access.cross_subject' }).at(-1).event.payload.basis, 'office')
})

test('health staff no longer hold the support workspace', async () => {
  assert.equal(scopesForRoles(['health-staff']).some((scope) => scope.includes(':support:')), false)
  const h = harness()
  assert.equal((await read(h, 'health-1', firstRead('support'))).status, 403)
})

test('the registrar or an administrator sets assignments, never their own, and ending one takes effect at once', async () => {
  const h = harness({ assignments: [] })
  const unit = firstRead('support')
  const body = { staffId: 'coach-1', studentIds: ['student-1', 'student-2'] }
  assert.equal((await h.call('advisor-1', 'POST', '/v1/platform/assignments', { body })).status, 403)
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/assignments', { body })).status, 403)
  const self = await h.call('registrar-1', 'POST', '/v1/platform/assignments', { body: { staffId: 'registrar-1', studentIds: ['student-1'] } })
  assert.equal(self.status, 403)
  assert.equal(self.body.error.code, 'SELF_ASSIGNMENT')
  assert.equal((await h.call('registrar-1', 'POST', '/v1/platform/assignments', { body: { staffId: 'coach-1' } })).status, 400)
  assert.equal((await h.call('registrar-1', 'POST', '/v1/platform/assignments', { body: { staffId: 'coach-1', studentIds: [] } })).status, 400)
  assert.equal((await h.call('registrar-1', 'POST', '/v1/platform/assignments', { body: { ...body, endsAt: 'tomorrow' } })).status, 400)

  assert.equal((await read(h, 'coach-1', unit)).status, 403)
  const made = await h.call('admin-1', 'POST', '/v1/platform/assignments', { body })
  assert.equal(made.status, 201)
  assert.equal(made.body.assignments.length, 2)
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/assignments', { body })).body.assignments.length, 0) // already held
  assert.equal((await read(h, 'coach-1', unit)).status, 200)
  assert.equal((await read(h, 'coach-1', unit, 'student-3')).status, 403)

  // The coach sees their own assignments; a manager sees all.
  assert.equal((await h.call('coach-1', 'GET', '/v1/platform/assignments')).body.assignments.length, 2)
  assert.equal((await h.call('advisor-1', 'GET', '/v1/platform/assignments')).body.assignments.length, 0)
  assert.equal((await h.call('registrar-1', 'GET', '/v1/platform/assignments')).body.assignments.length, 2)

  const ended = await h.call('registrar-1', 'POST', `/v1/platform/assignments/${made.body.assignments[0].id}/end`, { body: {} })
  assert.equal(ended.body.assignment.status, 'ended')
  assert.equal((await read(h, 'coach-1', unit, made.body.assignments[0].studentId)).status, 403)
  assert.equal((await read(h, 'coach-1', unit, made.body.assignments[1].studentId)).status, 200)
  assert.equal((await h.call('registrar-1', 'POST', '/v1/platform/assignments/asg-999999/end', { body: {} })).status, 404)

  // Survives a restart: an ended assignment stays ended, and the ledger holds one entry per change.
  h.restart()
  assert.equal((await read(h, 'coach-1', unit, made.body.assignments[0].studentId)).status, 403)
  assert.equal(h.api.audit.query({ type: 'platform.assignment_added' }).length, 2)
  assert.equal(h.api.audit.query({ type: 'platform.assignment_ended' }).length, 1)
})

test('an assignment with an end date lapses on its own', async () => {
  const h = harness({ assignments: [] })
  const unit = firstRead('support')
  const endsAt = new Date(Date.parse('2026-10-18T12:00:00.000Z') + 10 * DAY).toISOString()
  assert.equal((await h.call('registrar-1', 'POST', '/v1/platform/assignments', { body: { staffId: 'coach-1', studentIds: ['student-1'], endsAt } })).status, 201)
  assert.equal((await read(h, 'coach-1', unit)).status, 200)
  h.advance(11 * DAY)
  h.renewTokens()
  assert.equal((await read(h, 'coach-1', unit)).status, 403)
  assert.equal((await h.call('coach-1', 'GET', '/v1/platform/assignments')).body.assignments[0].status, 'lapsed')
})

test('a program assignment covers the students in that program, by the program the student is in now', () => {
  const programs = { 'student-1': 'CS', 'student-2': 'NURS' }
  const files = new Map()
  const storage = { getItem: (key) => files.get(key) ?? null, setItem: (key, value) => files.set(key, value) }
  const store = createAssignmentStore({ storage, programOf: (id) => programs[id] ?? null })
  store.assign({ actor: { id: 'registrar-1' }, staffId: 'advisor-1', programCode: 'CS' })
  assert.equal(store.covers('advisor-1', 'student-1').ok, true)
  assert.equal(store.covers('advisor-1', 'student-2').ok, false)
  assert.equal(store.covers('advisor-1', 'student-9').ok, false)
  programs['student-1'] = 'NURS'
  assert.equal(store.covers('advisor-1', 'student-1').ok, false)
  assert.equal(store.covers('advisor-2', 'student-1').ok, false)
})

test('an assignment store that cannot be read stops startup', async () => {
  const h = harness()
  fs.mkdirSync(path.join(h.dir, 'records'), { recursive: true })
  fs.writeFileSync(path.join(h.dir, 'records', 'assignments-v1.json'), '{not json')
  assert.throws(() => h.restart(), /unreadable/i)
})

test('requests in a protected workspace are shown to the administrator and auditor as counts, not subjects', async () => {
  const h = harness()
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'] } })
  const made = await h.call('student-1', 'POST', DISCLOSURE, { body: {} })
  assert.equal(made.status, 202)
  const id = made.body.proposal.id

  for (const who of ['admin-1', 'auditor-1']) {
    const list = await h.call(who, 'GET', '/v1/platform/proposals')
    assert.deepEqual(list.body.proposals, [], who)
    assert.deepEqual(list.body.protectedCounts, { records: 1 }, who)
    assert.equal((await h.call(who, 'GET', `/v1/platform/proposals/${id}`)).status, 404, who)
  }
  assert.equal((await h.call('admin-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Fine.' } })).status, 404)

  // The roles the workspace names, and the person, see it; others do not and see no counts.
  assert.equal((await h.call('registrar-1', 'GET', '/v1/platform/proposals')).body.proposals.length, 1)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/proposals')).body.proposals.length, 1)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/proposals')).body.protectedCounts, undefined)
  assert.equal((await h.call('dining-1', 'GET', '/v1/platform/proposals')).body.proposals.length, 0)
  assert.equal((await h.call('registrar-1', 'GET', '/v1/platform/proposals')).body.protectedCounts, undefined)
})
