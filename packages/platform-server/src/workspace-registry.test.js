import test from 'node:test'
import assert from 'node:assert/strict'
import { ACTORS, createHarness } from './test-harness.js'
import { PROTECTED_WORKSPACES } from './access-scope.js'
import { createEventReadAccess } from './event-read-access.js'
import { PRIVATE_WORKSPACE_ADDED, WORKSPACE_DECLARATION_SET, createWorkspaceRegistry } from './workspace-registry.js'
import { createEvent } from '../../../src/contracts/event.js'

const actorOf = (id) => ACTORS.find((actor) => actor.id === id)
const post = (h, body) => h.call('service-1', 'POST', '/v1/platform/events', { body })
const about = (workspace, extra = {}) => ({ type: 'enrollment.confirmed', entityRefs: [{ type: 'student', id: 'student-1' }], payload: { term: 'F26' }, ...(workspace !== undefined ? { workspace } : {}), ...extra })
const readers = (h, ids) => Object.fromEntries(ids.map((id) => [id, h.api.eventStore.all({ actor: actorOf(id) }).length]))

test('declaration is required by default: an event about a student with no workspace is refused, naming the field', async () => {
  const h = createHarness()
  const refused = await post(h, about())
  assert.equal(refused.status, 400)
  assert.equal(refused.body.error.code, 'EVENT_WORKSPACE_REQUIRED')
  assert.deepEqual(refused.body.error.details.fields, ['workspace'])
  const state = await h.call('auditor-1', 'GET', '/v1/platform/workspaces/private')
  assert.equal(state.body.declarationRequired, true)
  assert.equal(state.body.declarationDecided, false)
  assert.equal((await post(h, about('enrollment'))).status, 201)
  // the first explicit decision is recorded even when it keeps the default, and a restart keeps what was decided
  await h.call('admin-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: true } })
  assert.equal(h.api.audit.entries().filter((entry) => entry.event.type === WORKSPACE_DECLARATION_SET).length, 1)
  assert.equal(h.restart().privateWorkspaces.declarationRequired(), true)
})

test('an administrator can turn the requirement off, and an event with no workspace is then accepted and counted', async () => {
  const h = createHarness()
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: false } })).body.declarationRequired, false)
  const written = await post(h, about())
  assert.equal(written.status, 201)
  assert.equal(written.body.undeclared, true)
  assert.deepEqual(written.body.warning, { code: 'EVENT_WORKSPACE_UNDECLARED', field: 'workspace' })
  assert.equal((await post(h, about('enrollment'))).body.undeclared, undefined)
  // an event about nobody needs no declaration
  assert.equal((await post(h, { type: 'term.opened', entityRefs: [{ type: 'term', id: 'F26' }] })).body.undeclared, undefined)
  const state = await h.call('auditor-1', 'GET', '/v1/platform/workspaces/private')
  assert.equal(state.body.undeclaredEvents, 1)
  assert.equal(state.body.declarationRequired, false)
})

test('once declaration is required, an undeclared event about a student is refused with a message that names the field', async () => {
  const h = createHarness()
  assert.equal((await h.call('service-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: true } })).status, 403)
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: 'yes' } })).status, 400)
  assert.equal((await h.call('admin-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: true } })).body.declarationRequired, true)
  for (const body of [about(), about(undefined, { entityRefs: [], payload: { studentId: 'student-1' } }), about(undefined, { entityRefs: [{ type: 'person', id: 'student-1' }] })]) {
    const refused = await post(h, body)
    assert.equal(refused.status, 400)
    assert.equal(refused.body.error.code, 'EVENT_WORKSPACE_REQUIRED')
    assert.deepEqual(refused.body.error.details.fields, ['workspace'])
    assert.match(refused.body.error.message, /workspace field/)
  }
  assert.equal(h.api.eventStore.all({ actor: actorOf('admin-1') }).length, 0, 'nothing was written')
  assert.equal((await post(h, about('enrollment'))).status, 201)
  assert.equal((await post(h, about(undefined, { payload: { workspaceId: 'enrollment' } }))).status, 201, 'the payload marker still declares')
  assert.equal((await post(h, { type: 'term.opened', entityRefs: [{ type: 'term', id: 'F26' }] })).status, 201)
  const ledger = h.api.audit.entries().filter((entry) => entry.event.type === WORKSPACE_DECLARATION_SET)
  assert.equal(ledger.length, 1)
  assert.deepEqual(ledger[0].event.payload, { required: true })
})

test('a declared workspace must be known, and must agree with the payload marker', async () => {
  const h = createHarness()
  for (const workspace of ['made-up', 'Student-Health', 7, null, '']) {
    const refused = await post(h, about(workspace))
    assert.equal(refused.status, 400, String(workspace))
    assert.equal(refused.body.error.code, 'EVENT_WORKSPACE_UNKNOWN')
    assert.deepEqual(refused.body.error.details.fields, ['workspace'])
  }
  assert.equal((await post(h, about(undefined, { payload: { workspaceId: 'made-up' } }))).body.error.details.fields[0], 'payload.workspaceId')
  assert.equal((await post(h, about(undefined, { payload: { workspaceIds: ['records', 'made-up'] } }))).body.error.details.fields[0], 'payload.workspaceIds')
  const conflict = await post(h, about('records', { payload: { workspaceId: 'dorms' } }))
  assert.equal(conflict.body.error.code, 'EVENT_WORKSPACE_CONFLICT')
  assert.equal((await post(h, about('records', { payload: { workspaceId: 'records' } }))).status, 201)
  assert.equal(h.api.eventStore.all({ actor: actorOf('registrar-1') }).length, 1)
})

test('the declared workspace is kept with the event and decides who reads it, in the store and the feed', async () => {
  const h = createHarness()
  const written = await post(h, about('student-health'))
  assert.equal(written.status, 201)
  const stored = h.api.eventStore.all({ actor: actorOf('health-1') }).find((event) => event.id === written.body.id)
  assert.equal(stored.payload.workspaceId, 'student-health')
  assert.deepEqual(readers(h, ['student-1', 'student-2', 'health-1', 'admin-1', 'auditor-1', 'registrar-1', 'advisor-1']), { 'student-1': 1, 'student-2': 0, 'health-1': 1, 'admin-1': 0, 'auditor-1': 0, 'registrar-1': 0, 'advisor-1': 0 })
  const feed = await h.call('auditor-1', 'GET', '/v1/platform/events')
  assert.deepEqual(feed.body.events, [])
  assert.equal(feed.body.withheld, 1)
})

test('an institution can mark another workspace private without editing access-scope, and the ledger records it', async () => {
  const h = createHarness()
  assert.equal(PROTECTED_WORKSPACES.finances, undefined)
  await post(h, about('finances'))
  assert.deepEqual(readers(h, ['student-1', 'student-2', 'aid-1', 'accounts-1', 'admin-1', 'auditor-1']), { 'student-1': 1, 'student-2': 0, 'aid-1': 1, 'accounts-1': 1, 'admin-1': 1, 'auditor-1': 1 })

  assert.equal((await h.call('auditor-1', 'POST', '/v1/platform/workspaces/private', { body: { workspaceId: 'finances', roles: ['student-accounts'] } })).status, 403)
  const added = await h.call('admin-1', 'POST', '/v1/platform/workspaces/private', { body: { workspaceId: 'finances', roles: ['student-accounts'] } })
  assert.equal(added.status, 201)
  assert.deepEqual(added.body.workspace.roles, ['student-accounts'])

  // the same event is now read only by that workspace's roles and by the student it is about
  assert.deepEqual(readers(h, ['student-1', 'student-2', 'aid-1', 'accounts-1', 'admin-1', 'auditor-1', 'registrar-1']), { 'student-1': 1, 'student-2': 0, 'aid-1': 0, 'accounts-1': 1, 'admin-1': 0, 'auditor-1': 0, 'registrar-1': 0 })
  const feed = await h.call('admin-1', 'GET', '/v1/platform/events')
  assert.deepEqual(feed.body.events, [])

  // a subscriber is handed it by the same rule
  const heard = { accounts: 0, aid: 0, student: 0 }
  h.api.eventStore.subscribe('*', () => { heard.accounts += 1 }, { headers: { authorization: `Bearer ${h.tokens['accounts-1']}` } })
  h.api.eventStore.subscribe('*', () => { heard.aid += 1 }, { headers: { authorization: `Bearer ${h.tokens['aid-1']}` } })
  h.api.eventStore.subscribe('*', () => { heard.student += 1 }, { headers: { authorization: `Bearer ${h.tokens['student-1']}` } })
  await post(h, about('finances'))
  assert.deepEqual(heard, { accounts: 1, aid: 0, student: 1 })

  const entries = h.api.audit.entries().filter((entry) => entry.event.type === PRIVATE_WORKSPACE_ADDED)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].event.actor.id, 'admin-1')
  assert.deepEqual(entries[0].event.payload, { privateWorkspace: 'finances', roles: ['student-accounts'] })
  // the entry about the addition is itself readable by the auditor: it is not stubbed as a private event
  const audit = await h.call('auditor-1', 'GET', '/v1/platform/audit')
  assert.equal(audit.body.entries.find((entry) => entry.event.type === PRIVATE_WORKSPACE_ADDED).restricted, undefined)
  const listed = await h.call('auditor-1', 'GET', '/v1/platform/workspaces/private')
  assert.deepEqual(listed.body.added.map((item) => item.workspaceId), ['finances'])
  assert.equal(listed.body.builtIn.length, Object.keys(PROTECTED_WORKSPACES).length)
})

test('a workspace marked private stays private after a restart, because it is rebuilt from the ledger', async () => {
  const h = createHarness()
  await h.call('admin-1', 'POST', '/v1/platform/workspaces/private', { body: { workspaceId: 'finances', roles: ['student-accounts'] } })
  await h.call('admin-1', 'PUT', '/v1/platform/workspaces/declaration', { body: { required: true } })
  await post(h, about('finances'))
  h.restart()
  assert.deepEqual(readers(h, ['student-1', 'accounts-1', 'aid-1', 'admin-1']), { 'student-1': 1, 'accounts-1': 1, 'aid-1': 0, 'admin-1': 0 })
  assert.equal((await post(h, about())).status, 400)
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/workspaces/private', { body: { workspaceId: 'finances', roles: ['student-accounts'] } })).status, 409)
})

test('only additions are possible, to a known workspace, for staff roles that may read other people\'s records', async () => {
  const h = createHarness()
  const add = (body) => h.call('admin-1', 'POST', '/v1/platform/workspaces/private', { body })
  const unknown = await add({ workspaceId: 'security', roles: ['safety-responder'] })
  assert.equal(unknown.status, 400)
  assert.equal(unknown.body.error.code, 'WORKSPACE_UNKNOWN')
  assert.equal((await add({ workspaceId: 'student-health', roles: ['institution-admin'] })).status, 409, 'a built-in workspace cannot be given other readers')
  for (const roles of [undefined, [], ['student'], ['auditor'], ['made-up'], 'registrar', Array(21).fill('registrar'), ['parking-manager'], ['institution-admin'], ['student-accounts', 'registrar']]) {
    const refused = await add({ workspaceId: 'finances', roles })
    assert.equal(refused.status, 400, JSON.stringify(roles))
    assert.equal(refused.body.error.code, 'WORKSPACE_ROLES_INVALID')
  }
  assert.equal(h.api.audit.entries().some((entry) => entry.event.type === PRIVATE_WORKSPACE_ADDED), false)
  assert.equal((await add({ workspaceId: 'finances', roles: ['student-accounts', 'student-accounts'] })).body.workspace.roles.length, 1)
})

test('an unknown workspace on a stored event is treated as private, including the ones an institution added', () => {
  const log = []
  const registry = createWorkspaceRegistry({
    audit: { entries: () => [{ event: { type: PRIVATE_WORKSPACE_ADDED, at: '2026-10-18T12:00:00.000Z', actor: { id: 'admin-1' }, payload: { privateWorkspace: 'finances', roles: ['student-accounts'] } } }] },
  })
  const store = createEventReadAccess({
    log: { append: (event) => { log.push(event); return { seq: log.length } }, all: () => log },
    assignments: { covers: () => ({ ok: false }) },
    lookups: () => ({ scopeOf: () => [], unitKnown: () => true, subjectOfProposal: () => null }),
    workspaces: registry,
  })
  const event = createEvent({ type: 'enrollment.confirmed', entityRefs: [{ type: 'student', id: 's-1' }], payload: { workspaceId: 'security' }, actor: { kind: 'system', id: 'svc' } })
  const reader = (id, ...roles) => ({ id, roles })
  assert.equal(store.mayRead(reader('a', 'institution-admin'), event), false)
  assert.equal(store.mayRead(reader('x', 'auditor'), event), false)
  assert.equal(store.mayRead(reader('s-1', 'student'), event), true)
  // every private workspace's reader needs to be a reader of all of them, so the added workspace counts too
  assert.equal(store.mayRead(reader('t', 'student-accounts'), event), false)
  assert.deepEqual(registry.privateIds().slice(-1), ['finances'])
})

test('a ledger entry that names a built-in or unknown workspace does not change who reads it', () => {
  const entry = (privateWorkspace, roles) => ({ event: { type: PRIVATE_WORKSPACE_ADDED, payload: { privateWorkspace, roles } } })
  const registry = createWorkspaceRegistry({ audit: { entries: () => [entry('student-health', ['institution-admin']), entry('made-up', ['registrar']), entry(7, ['registrar']), entry('finances', 'nope')] } })
  assert.deepEqual(registry.viewersOf('student-health'), PROTECTED_WORKSPACES['student-health'])
  assert.equal(registry.viewersOf('made-up'), null)
  assert.equal(registry.viewersOf('finances'), null)
})

test('a ledger entry the platform would not have written is not honoured, and the first entry for a workspace stands', () => {
  const entry = (privateWorkspace, roles) => ({ event: { type: PRIVATE_WORKSPACE_ADDED, at: '2026-10-18T12:00:00.000Z', actor: { id: 'admin-1' }, payload: { privateWorkspace, roles } } })
  const empty = createWorkspaceRegistry({ audit: { entries: () => [entry('finances', []), entry('finances', ['institution-admin']), entry('finances', ['parking-manager'])] } })
  assert.equal(empty.viewersOf('finances'), null, 'no readers, the administrator, or a role that does not work there')
  const first = createWorkspaceRegistry({ audit: { entries: () => [entry('finances', ['student-accounts']), entry('finances', ['financial_aid_reviewer'])] } })
  assert.deepEqual([...first.viewersOf('finances')], ['student-accounts'])
})

test('a workspace name that is an object property is not a private workspace', async () => {
  const registry = createWorkspaceRegistry()
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.equal(registry.viewersOf(name), null, name)
    assert.equal(registry.isKnown(name), false, name)
  }
  const h = createHarness()
  assert.equal((await post(h, { type: 'constructor.x', entityRefs: [{ type: 'student', id: 'student-1' }], workspace: 'enrollment' })).status, 201)
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/events')).status, 200)
  assert.equal((await post(h, about('constructor'))).status, 400)
})
