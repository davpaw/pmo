import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { READ_ONLY_ROLES, READ_ONLY_WORKSPACE_ACCESS_BY_ROLE, WORKSPACE_ACCESS_BY_ROLE, scopesForRoles } from './auth.js'
import { createHarness } from './test-harness.js'

const unit = (id) => GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === id)
const DIRECTORY = unit('highered.people.directory')
const ROLE_REQUEST = unit('highered.people.role-request')
const METRIC = unit('highered.reports.metric')
const REPORT_BUILD = unit('highered.reports.report-build')

const harness = () => createHarness({
  apiOptions: { readHandlers: { [DIRECTORY.id]: () => ({ entries: [] }), [METRIC.id]: () => ({ value: 1 }) } },
})
const denied = (response) => response.status === 403 && response.body.error.code === 'AUTHORIZATION_DENIED'

// The scopes every role held before reads and proposals were split: both together, and read only for a proxy.
const before = (role) => (WORKSPACE_ACCESS_BY_ROLE[role] || []).flatMap((workspace) => (READ_ONLY_ROLES.includes(role) ? ['read'] : ['read', 'propose']).map((operation) => `highered:workspace:${workspace}:${operation}`))

test('a student reads the staff directory and cannot propose in the people workspace', async () => {
  const h = harness()
  const read = await h.call('student-1', 'GET', DIRECTORY.api.path)
  assert.equal(read.status, 200)
  assert.deepEqual(read.body.data, { entries: [] })
  assert.equal(denied(await h.call('student-1', 'POST', ROLE_REQUEST.api.path, { body: { payload: { role: 'registrar' } } })), true)
  assert.deepEqual(scopesForRoles(['student']).filter((scope) => scope.includes(':people:')), ['highered:workspace:people:read'])
})

test('a student reads the directory as themselves and never as another person', async () => {
  const h = harness()
  const other = await h.call('student-1', 'GET', DIRECTORY.api.path, { query: { subject: 'student-2', accessReason: 'Looking up another student' } })
  assert.equal(other.status, 403)
  assert.equal(other.body.error.code, 'CROSS_SUBJECT_DENIED')
})

test('a proxy still reaches nothing in the people workspace', async () => {
  const h = harness()
  assert.equal(denied(await h.call('proxy-1', 'GET', DIRECTORY.api.path)), true)
  assert.equal(scopesForRoles(['proxy']).some((scope) => scope.includes(':people:')), false)
})

test('leaders view reports without being able to build, export or subscribe', async () => {
  const h = harness()
  for (const who of ['registrar-1', 'dean-1', 'director-1', 'yield-1']) {
    const view = await h.call(who, 'GET', METRIC.api.path)
    assert.equal(view.status, 200, who)
    assert.equal(denied(await h.call(who, 'POST', REPORT_BUILD.api.path, { body: { payload: { name: 'Retention' } } })), true, who)
    for (const id of ['highered.reports.report-export', 'highered.reports.report-subscription']) {
      assert.equal(denied(await h.call(who, 'POST', unit(id).api.path, { body: { payload: {} } })), true, `${who} ${id}`)
    }
  }
})

test('analysts and executives keep both read and propose in reports', async () => {
  const h = harness()
  for (const who of ['research-1', 'exec-1', 'steward-1', 'admin-1']) {
    assert.equal((await h.call(who, 'GET', METRIC.api.path)).status, 200, who)
    assert.equal(denied(await h.call(who, 'POST', REPORT_BUILD.api.path, { body: { payload: { name: 'Retention' } } })), false, who)
  }
})

test('the split adds reads and takes nothing away from any role', () => {
  const roles = new Set([...Object.keys(WORKSPACE_ACCESS_BY_ROLE), ...Object.keys(READ_ONLY_WORKSPACE_ACCESS_BY_ROLE)])
  for (const role of roles) {
    const now = scopesForRoles([role])
    for (const scope of before(role)) assert.ok(now.includes(scope), `${role} keeps ${scope}`)
    const added = now.filter((scope) => !before(role).includes(scope))
    const expected = (READ_ONLY_WORKSPACE_ACCESS_BY_ROLE[role] || []).map((workspace) => `highered:workspace:${workspace}:read`)
    assert.deepEqual(added.sort(), expected.sort(), `${role} gains only the listed reads`)
  }
})

test('the read-only table names known roles and known workspaces, and never a workspace the role already holds in full', () => {
  const known = new Set(GW_MCP_WORK_UNIT_REGISTRY.map((item) => item.workspaceId))
  for (const [role, workspaces] of Object.entries(READ_ONLY_WORKSPACE_ACCESS_BY_ROLE)) {
    assert.ok(WORKSPACE_ACCESS_BY_ROLE[role], `${role} is a platform role`)
    for (const workspace of workspaces) {
      assert.ok(known.has(workspace), `${workspace} is a workspace`)
      assert.equal(WORKSPACE_ACCESS_BY_ROLE[role].includes(workspace), false, `${role} holds ${workspace} in full`)
      assert.ok(GW_MCP_WORK_UNIT_REGISTRY.some((item) => item.workspaceId === workspace && item.effect === 'read'), `${workspace} has a read unit`)
    }
  }
})
