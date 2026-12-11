import test from 'node:test'
import assert from 'node:assert/strict'
import { createEvent } from '../../../src/contracts/event.js'
import { PROTECTED_WORKSPACES } from './access-scope.js'
import { CROSS_SUBJECT_ROLES, WORKSPACE_ACCESS_BY_ROLE } from './auth.js'
import { createEventReadAccess, SPANNING_WORKSPACE_RULE } from './event-read-access.js'
import { ACTORS, createHarness } from './test-harness.js'
import { KNOWN_WORKSPACE_IDS } from './workspace-registry.js'

const actorOf = (id) => ACTORS.find((actor) => actor.id === id)
const person = (id, ...roles) => ({ id, roles })
const about = (payload = {}, entityRefs = [{ type: 'student', id: 'student-1' }]) => createEvent({ type: 'office.noted', entityRefs, payload, actor: { kind: 'system', id: 'svc' } })

// Every cross-student role is assigned to the student, so only the workspace decides what it reads.
const storeWith = (events, extra = {}) => {
  const log = { append: (event) => { events.push(event); return { seq: events.length, event } }, all: () => events }
  return createEventReadAccess({
    log,
    assignments: { covers: () => ({ ok: true }) },
    lookups: () => ({ scopeOf: () => [], unitKnown: () => true, subjectOfProposal: () => 'student-1', ...extra }),
  })
}
const reads = (store, actor, event) => store.all({ actor }).some((seen) => seen.id === event.id)
const readsIn = (actor, workspaceId, extra) => {
  const event = about({ workspaceId })
  return reads(storeWith([event], extra), actor, event)
}

// What each role may be expected to read by hand: the workspaces it works in, less the protected ones it is not named in.
const EXPECTED = {
  'operations-manager':[],
  'access-admin':[],
  advisor: ['academics', 'registration', 'programs', 'records', 'schedule-optimizer', 'support', 'catalog', 'enrollment'],
  registrar: ['registration', 'records', 'academics', 'enrollment', 'programs', 'catalog', 'schedule-optimizer', 'admissions'],
  financial_aid_reviewer: ['student-aid', 'aid-eligibility', 'finances'],
  'student-accounts': ['finances'],
  'support-coach': ['support'],
  'id-office': ['student-id'],
  'health-staff': ['student-health'],
  'housing-coordinator': ['dorms'],
  'dining-manager': ['food-plans'],
  'parking-manager': ['parking'],
  'admissions-reader': ['admissions', 'review-workspace'],
  'admissions-director': ['admissions', 'enrollment', 'review-workspace'],
  'department-admin': ['people'],
  'safety-responder': ['safety'],
  'safety-lead': ['safety'],
  'events-moderator': ['campus-life'],
}

test('the table of what each office role reads covers every cross-student role', () => {
  assert.deepEqual(Object.keys(EXPECTED).sort(), CROSS_SUBJECT_ROLES.filter((role) => role !== 'institution-admin').sort())
  for (const role of Object.keys(EXPECTED)) assert.deepEqual(EXPECTED[role], WORKSPACE_ACCESS_BY_ROLE[role]||[], role)
})

test('every cross-student role reads an event in a workspace it works in, and none in another', () => {
  for (const role of CROSS_SUBJECT_ROLES.filter((item) => item !== 'institution-admin')) {
    const actor = person(`${role}-x`, role)
    for (const workspaceId of KNOWN_WORKSPACE_IDS) {
      const works = EXPECTED[role].includes(workspaceId)
      const viewers = PROTECTED_WORKSPACES[workspaceId]
      assert.equal(readsIn(actor, workspaceId), works && (!viewers || viewers.includes(role)), `${role} on ${workspaceId}`)
    }
  }
})

test('a parking manager no longer reads an enrolment event, and a registrar still does', () => {
  assert.equal(readsIn(person('p', 'parking-manager'), 'enrollment'), false)
  assert.equal(readsIn(person('p', 'parking-manager'), 'parking'), true)
  assert.equal(readsIn(person('r', 'registrar'), 'enrollment'), true)
  assert.equal(readsIn(person('d', 'dining-manager'), 'enrollment'), false)
  assert.equal(readsIn(person('a', 'admissions-reader'), 'enrollment'), false)
  assert.equal(readsIn(person('a', 'admissions-director'), 'enrollment'), true)
})

test('the administrator and auditor keep the oversight read of unprotected workspaces and gain nothing in protected ones', () => {
  for (const workspaceId of KNOWN_WORKSPACE_IDS) {
    const open = !PROTECTED_WORKSPACES[workspaceId]
    assert.equal(readsIn(person('adm', 'institution-admin'), workspaceId), open, `administrator on ${workspaceId}`)
    assert.equal(readsIn(person('aud', 'auditor'), workspaceId), open, `auditor on ${workspaceId}`)
  }
})

test('no role gains a read it lacked: whatever is read with a declared workspace was read without one', () => {
  const roles = [...CROSS_SUBJECT_ROLES, 'auditor', 'student', 'proxy', 'service', 'recruiter']
  for (const role of roles) {
    const actor = person(`${role}-x`, role)
    const undeclared = about()
    const before = reads(storeWith([undeclared]), actor, undeclared)
    for (const workspaceId of KNOWN_WORKSPACE_IDS) {
      if (readsIn(actor, workspaceId)) assert.equal(before || PROTECTED_WORKSPACES[workspaceId] !== undefined, true, `${role} on ${workspaceId}`)
    }
  }
})

test('an event that names no workspace is not narrowed, so what reports today keeps being read', () => {
  const event = about()
  const store = storeWith([event])
  for (const role of CROSS_SUBJECT_ROLES) assert.equal(reads(store, person(`${role}-x`, role), event), !['operations-manager','access-admin'].includes(role), role)
})

test('the spanning rule is named, and an event in several workspaces is read by a role that works in one of them', () => {
  assert.equal(SPANNING_WORKSPACE_RULE, 'works-in-one-and-named-for-each-private')
  const event = about({ workspaceIds: ['enrollment', 'admissions'] })
  const store = storeWith([event])
  for (const role of ['admissions-director', 'registrar', 'admissions-reader', 'advisor', 'institution-admin']) assert.equal(reads(store, person(`${role}-x`, role), event), true, role)
  for (const role of ['parking-manager', 'dining-manager', 'id-office', 'housing-coordinator', 'student-accounts', 'financial_aid_reviewer']) assert.equal(reads(store, person(`${role}-x`, role), event), false, role)
  assert.equal(reads(store, person('x', 'parking-manager', 'dining-manager'), event), false)
  assert.equal(reads(store, person('x', 'parking-manager', 'registrar'), event), true)
})

test('a private workspace in a spanning event is read only by its named readers, however the other workspace is held', () => {
  const event = about({ workspaceIds: ['dorms', 'finances'] })
  const store = storeWith([event])
  assert.equal(reads(store, person('h', 'housing-coordinator'), event), true)
  for (const role of CROSS_SUBJECT_ROLES.filter((item) => item !== 'housing-coordinator')) assert.equal(reads(store, person(`${role}-x`, role), event), false, role)
  // two private workspaces: each needs one of its own readers, and the person holds one role for each
  const both = about({ workspaceIds: ['dorms', 'student-health'] })
  for (const role of ['housing-coordinator', 'health-staff']) assert.equal(reads(storeWith([both]), person(`${role}-x`, role), both), false, role)
  assert.equal(reads(storeWith([both]), person('x', 'housing-coordinator', 'health-staff'), both), true)
  assert.equal(reads(storeWith([both]), person('a', 'institution-admin'), both), false)
  assert.equal(reads(storeWith([both]), person('a', 'auditor'), both), false)
})

test('a role named like an inherited property, or a mixed known and unknown workspace, never throws and never opens an event', () => {
  const event = about({ workspaceId: 'enrollment' })
  assert.equal(reads(storeWith([event]), person('x', 'constructor', 'toString'), event), false)
  const mixed = about({ workspaceIds: ['enrollment', 'made-up'] })
  for (const role of CROSS_SUBJECT_ROLES) assert.equal(reads(storeWith([mixed]), person(`${role}-x`, role), mixed), false, role)
})

test('an approver reads the events about a proposal for the workspace of their own task, and no more than their role could', () => {
  const proposalEvent = about({}, [{ type: 'proposal', id: 'p-1' }])
  const extra = (...mine) => ({
    workspacesOfProposal: () => ['finances', 'registration'],
    approvalWorkspaces: (id, actor) => (id === 'p-1' && actor.id === 'approver' ? mine : []),
  })
  const approver = person('approver', 'parking-manager')
  // a parking manager works in neither workspace of the proposal, so only the task puts them there
  assert.equal(reads(storeWith([proposalEvent], extra()), approver, proposalEvent), false)
  assert.equal(reads(storeWith([proposalEvent], extra('registration')), approver, proposalEvent), true)
  assert.equal(reads(storeWith([proposalEvent], extra('registration')), person('someone-else', 'parking-manager'), proposalEvent), false)
  // the task covers a workspace only for the proposal it is on
  const other = about({}, [{ type: 'proposal', id: 'p-2' }])
  assert.equal(reads(storeWith([other], { workspacesOfProposal: () => ['registration'], approvalWorkspaces: extra('registration').approvalWorkspaces }), approver, other), false)
  // a task in a private workspace does not make the person a reader of it
  const private_ = about({}, [{ type: 'proposal', id: 'p-1' }])
  assert.equal(reads(storeWith([private_], { scopeOf: () => ['dorms'], workspacesOfProposal: () => ['dorms'], approvalWorkspaces: () => ['dorms'] }), approver, private_), false)
  // an unknown workspace on the task covers nothing
  assert.equal(reads(storeWith([proposalEvent], extra('made-up')), approver, proposalEvent), false)
  // and a role with no cross-student reach gains none
  assert.equal(reads(storeWith([proposalEvent], extra('registration')), person('approver', 'dean'), proposalEvent), false)
})

test('an advisor who approves a plan change reads the events about that proposal, through the platform', async () => {
  const h = createHarness()
  const made = await h.call('student-1', 'POST', '/v1/academics/academic-plan', { body: { subject: 'student-1', goal: 'Change the plan' } })
  assert.equal(made.status, 202)
  const posted = await h.call('service-1', 'POST', '/v1/platform/events', { body: { type: 'academics.note_logged', workspace: 'academics', entityRefs: [{ type: 'proposal', id: made.body.proposal.id }], payload: { term: 'F26' } } })
  assert.equal(posted.status, 201)
  const seen = (id) => h.api.eventStore.all({ actor: actorOf(id) }).length
  assert.deepEqual({ advisor: seen('advisor-1'), parking: seen('parking-1'), dining: seen('dining-1'), student: seen('student-1'), other: seen('student-2') }, { advisor: 1, parking: 0, dining: 0, student: 1, other: 0 })
})

test('the workspace of a work unit or of a proposal an event names decides, as a declaration does', () => {
  const unitEvent = about({ workUnitId: 'unit-parking' })
  const unitStore = storeWith([unitEvent], { workspaceOfUnit: (id) => (id === 'unit-parking' ? 'parking' : undefined) })
  assert.equal(reads(unitStore, person('p', 'parking-manager'), unitEvent), true)
  assert.equal(reads(unitStore, person('d', 'dining-manager'), unitEvent), false)

  const proposalEvent = about({}, [{ type: 'proposal', id: 'p-1' }])
  const proposalStore = storeWith([proposalEvent], { workspacesOfProposal: (id) => (id === 'p-1' ? ['registration', 'academics'] : []) })
  assert.equal(reads(proposalStore, person('r', 'registrar'), proposalEvent), true)
  assert.equal(reads(proposalStore, person('p', 'parking-manager'), proposalEvent), false)
  assert.equal(reads(proposalStore, person('c', 'student-accounts'), proposalEvent), false)
})

test('the narrowing reaches subscribers, and the student always reads their own event', () => {
  const events = []
  const store = storeWith(events)
  const heard = { parking: [], registrar: [] }
  store.subscribe('*', (event) => heard.parking.push(event.type), { getActor: () => person('p', 'parking-manager') })
  store.subscribe('*', (event) => heard.registrar.push(event.type), { getActor: () => person('r', 'registrar') })
  store.append(about({ workspaceId: 'enrollment' }))
  store.append(about({ workspaceId: 'parking' }))
  assert.equal(heard.parking.length, 1)
  assert.equal(heard.registrar.length, 1)
  assert.equal(reads(store, person('student-1', 'student'), events[0]), true)
})

test('through the platform: office roles read the enrolment event only where enrolment is their work', async () => {
  const h = createHarness()
  const posted = await h.call('service-1', 'POST', '/v1/platform/events', { body: { type: 'enrollment.confirmed', workspace: 'enrollment', entityRefs: [{ type: 'student', id: 'student-1' }], payload: { term: 'F26' } } })
  assert.equal(posted.status, 201)
  const seen = (id) => h.api.eventStore.all({ actor: actorOf(id) }).length
  assert.deepEqual(Object.fromEntries(['registrar-1', 'advisor-1', 'parking-1', 'dining-1', 'housing-1', 'id-office-1', 'accounts-1', 'admin-1', 'auditor-1', 'student-1', 'student-2'].map((id) => [id, seen(id)])), {
    'registrar-1': 1, 'advisor-1': 1, 'parking-1': 0, 'dining-1': 0, 'housing-1': 0, 'id-office-1': 0, 'accounts-1': 0, 'admin-1': 1, 'auditor-1': 1, 'student-1': 1, 'student-2': 0,
  })
})
