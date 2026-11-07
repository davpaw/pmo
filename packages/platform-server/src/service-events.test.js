import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createEvent } from '../../../src/contracts/event.js'
import { createServiceEventDispatcher, SERVICE_EVENT_DECISIONS } from './service-events.js'
import { createHarness } from './test-harness.js'

const AT = '2026-11-06T12:00:00.000Z'
const resultFor = (kind) => ({
  'case-routing': { answer: { caseId: 'case-1', category: 'academic', handoff: { to: 'academics', workUnit: 'highered.academics.academic-plan' } }, studentId: 'student-1' },
  'case-consent': { record: { caseId: 'case-1', studentId: 'student-1', recordedBy: 'owner-1', recordedAt: AT, source: 'student', scope: 'support-referral', granted: true } },
  'card-advance': { event: { studentId: 'student-1', kind: 'printed', by: 'owner-1', at: AT } },
  'role-changes': { changes: [{ assignmentId: 'RA-1', staffId: 'staff-1', role: 'advisor', scope: 'arts', from: 'pending-approval', to: 'active', by: 'owner-1', at: AT }] },
  'access-certified': { record: { scope: 'arts', by: 'owner-1', at: AT, kept: 1, revoked: 0, changes: [] } },
  'roommates-matched': { match: { a: 'student-1', b: 'student-2', score: 80 } },
  'maintenance-scheduled': { request: { id: 'repair-1', crewId: 'crew-1', scheduledFor: '2026-11-07' } },
  'fine-paid': { studentId: 'student-1', posting: { citationId: 'fine-1', amountCents: 1000, at: AT } },
  'disclosure-decided': { request: { incidentId: 'incident-1', to: 'conduct-office', status: 'denied', decidedBy: 'owner-1', decidedAt: AT } },
  'content-decided': { outcome: { targetKind: 'event', targetId: 'campus-1', decision: 'remove', visibility: 'hidden' } },
}[kind])

const decisionFor = (kind) => ({ id: 'decision-1', kind, status: 'succeeded', actor: { kind: 'person', id: 'owner-1' }, at: AT,
  causedBy: { proposalId: 'proposal-1' }, policyVersions: [{ policyId: 'owner-rule', version: 2 }], result: { ok: true, ...resultFor(kind) },
})

const rig = (kind = 'card-advance') => {
  const spec = SERVICE_EVENT_DECISIONS[kind]
  const storage = createMemoryStorage()
  const records = createMemoryStorage()
  records.setItem('decision-1', JSON.stringify(decisionFor(kind)))
  const calls = []
  const helpers = { [spec.helper]: (...args) => {
    calls.push(args)
    const sink = kind === 'case-routing' ? args[1] : args[0]
    const refs = kind === 'role-changes' ? [{ type: 'staff', id: 'staff-1' }] : [{ type: 'student', id: 'student-1' }]
    sink.append({ event: createEvent({ id: 'stable-helper-event', type: spec.type, entityRefs: refs, actor: { kind: 'person', id: 'owner-1' }, at: AT, payload: { stage: 'printed' } }) })
  } }
  let audit
  const build = () => {
    audit = createAuditLog({ storage, key: 'audit' })
    return createServiceEventDispatcher({ audit, helpers, readers: { [spec.owner]: (id) => JSON.parse(records.getItem(id) || 'null') } })
  }
  return { dispatcher: build(), build, storage, records, calls, spec, audit: () => audit }
}

for (const [kind, spec] of Object.entries(SERVICE_EVENT_DECISIONS)) {
  test(`${kind}: re-read an owning stored success, invoke ${spec.helper}, and append once across retry and restart`, () => {
    const r = rig(kind)
    assert.deepEqual(r.dispatcher.record(spec.owner, 'decision-1'), { appended: 1, events: 1 })
    assert.deepEqual(r.dispatcher.record(spec.owner, 'decision-1'), { appended: 0, events: 1 })
    assert.deepEqual(r.build().record(spec.owner, 'decision-1'), { appended: 0, events: 1 })
    const [entry] = r.audit().entries()
    assert.equal(r.audit().entries().length, 1)
    assert.equal(entry.event.type, spec.type)
    assert.equal(entry.event.payload.workspaceId, spec.workspace)
    assert.equal(entry.event.payload.ownerDecisionId, 'decision-1')
    assert.deepEqual(entry.event.causedBy, { proposalId: 'proposal-1' })
    assert.deepEqual(entry.event.policyVersions, [{ policyId: 'owner-rule', version: 2 }])
    assert.deepEqual(entry.event.actor, { kind: 'person', id: 'owner-1' })
    assert.equal(r.audit().verifyStored().valid, true)
    assert.equal(r.calls.length, 3)
    const args = r.calls[0]
    if (kind === 'case-routing') {
      assert.equal(args[0].tables.supportCases.length, 1)
      assert.deepEqual(args[0].routeFor(), resultFor(kind).answer)
    } else if (kind === 'maintenance-scheduled') assert.deepEqual(args[1], resultFor(kind).request)
    else if (kind === 'case-consent') assert.deepEqual(args[1], resultFor(kind).record)
    else if (kind === 'card-advance') assert.deepEqual(args[1], resultFor(kind).event)
    else if (kind === 'role-changes') assert.deepEqual(args[1], resultFor(kind).changes)
    else if (kind === 'access-certified') assert.deepEqual(args[1], resultFor(kind).record)
    else if (kind === 'disclosure-decided') assert.deepEqual(args[1], resultFor(kind).request)
    else if (kind === 'fine-paid') assert.deepEqual(args[1].posting, resultFor(kind).posting)
    else if (kind === 'content-decided') assert.deepEqual(args[1].outcome, resultFor(kind).outcome)
    else assert.equal(args[1].score, 80)
  })
}

test('an absent, failed, pending, request-only or automated outcome is never a fact', () => {
  const r = rig()
  for (const changes of [{ status: 'pending' }, { status: 'failed' }, { status: 'recorded' }, { result: { ok: false } }, { actor: { kind: 'agent', id: 'model' } }, { causedBy: null }, { policyVersions: [{ policyId: 'p', version: 0 }] }, { kind: 'roommates-matched' }, { id: 'different' }]) {
    r.records.setItem('decision-1', JSON.stringify({ ...decisionFor('card-advance'), ...changes }))
    assert.throws(() => r.dispatcher.record('student-id', 'decision-1'))
  }
  assert.throws(() => r.dispatcher.record('student-id', 'missing'), { code: 'OWNER_DECISION_NOT_SUCCEEDED' })
  assert.throws(() => r.dispatcher.record('unknown', 'decision-1'), { code: 'OWNER_DECISION_UNAVAILABLE' })
  assert.throws(() => r.dispatcher.record('constructor', 'decision-1'), { code: 'OWNER_DECISION_UNAVAILABLE' })
  assert.equal(r.calls.length, 0)
  assert.deepEqual(r.audit().entries(), [])
})

test('a stored outcome changed under the same id conflicts rather than changing immutable history', () => {
  const r = rig()
  r.dispatcher.record('student-id', 'decision-1')
  r.records.setItem('decision-1', JSON.stringify({ ...decisionFor('card-advance'), actor: { kind: 'person', id: 'different-person' } }))
  assert.throws(() => r.dispatcher.record('student-id', 'decision-1'), { code: 'OWNER_EVENT_CONFLICT' })
  assert.equal(r.audit().entries().length, 1)
})

test('a broken persistent audit write reports failure and does not claim successful recording; restart permits recovery', () => {
  const stored = createMemoryStorage()
  let broken = true
  const storage = { getItem: stored.getItem, setItem: (...args) => { if (broken) throw new Error('disk failed'); stored.setItem(...args) } }
  const helper = (sink) => sink.append({ event: createEvent({ id: 'card', type: 'identity.card_advanced', at: AT }) })
  const build = () => createServiceEventDispatcher({ audit: createAuditLog({ storage }), readers: { 'student-id': () => decisionFor('card-advance') }, helpers: { recordCardAdvance: helper } })
  const first = build()
  assert.throws(() => first.record('student-id', 'decision-1'), { code: 'OWNER_AUDIT_UNAVAILABLE' })
  broken = false
  assert.throws(() => first.record('student-id', 'decision-1'), { code: 'OWNER_AUDIT_UNAVAILABLE' }, 'an in-memory ghost must not count as durable')
  const restarted = build()
  assert.equal(restarted.record('student-id', 'decision-1').appended, 1)
  assert.equal(restarted.record('student-id', 'decision-1').appended, 0)
})

test('the API keeps missing owner paths disconnected; clients cannot submit fabricated owner results', async () => {
  const h = createHarness()
  assert.throws(() => h.api.recordOwnerDecision('people', 'decision-1'), { code: 'OWNER_DECISION_UNAVAILABLE' })
  for (const who of ['student-1', 'admin-1', 'auditor-1']) {
    const got = await h.call(who, 'POST', '/v1/platform/owner-decisions', { body: decisionFor('role-changes') })
    assert.equal(got.status, 404)
  }
  assert.equal(h.api.audit.entries().filter((entry) => Object.values(SERVICE_EVENT_DECISIONS).some((spec) => spec.type === entry.event.type)).length, 0)
})

test('async read-backs, corrupt ledgers and invalid helper events cannot record success', () => {
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const helpers = { recordCardAdvance: (sink) => sink.append({ event: createEvent({ id: 'card', type: 'identity.card_advanced', at: AT }) }) }
  const asyncReader = createServiceEventDispatcher({ audit, helpers, readers: { 'student-id': async () => decisionFor('card-advance') } })
  assert.throws(() => asyncReader.record('student-id', 'decision-1'), { code: 'OWNER_DECISION_INVALID' })
  const failed = createServiceEventDispatcher({ audit, helpers, readers: { 'student-id': () => decisionFor('card-advance') }, failed: () => true })
  assert.throws(() => failed.record('student-id', 'decision-1'), { code: 'OWNER_AUDIT_UNAVAILABLE' })
  const invalid = createServiceEventDispatcher({ audit, readers: { 'student-id': () => decisionFor('card-advance') }, helpers: { recordCardAdvance: (sink) => sink.append({ event: createEvent({ type: 'proposal.approved', at: AT }) }) } })
  assert.throws(() => invalid.record('student-id', 'decision-1'), { code: 'OWNER_EVENT_INVALID' })
  assert.deepEqual(audit.entries(), [])
})

test('async and non-emitting helpers fail closed without appending staged events', () => {
  for (const callback of [() => undefined, async (sink) => {
    sink.append({ event: createEvent({ id: 'card', type: 'identity.card_advanced', at: AT }) })
  }]) {
    const audit = createAuditLog({ storage: createMemoryStorage() })
    const dispatcher = createServiceEventDispatcher({ audit, readers: { 'student-id': () => decisionFor('card-advance') }, helpers: { recordCardAdvance: callback } })
    assert.throws(() => dispatcher.record('student-id', 'decision-1'), { code: 'OWNER_EVENT_INVALID' })
    assert.deepEqual(audit.entries(), [])
  }
})

test('a partial multi-event append resumes after restart without repeating the first event', () => {
  const stored = createMemoryStorage()
  let writes = 0
  const failingStorage = { getItem: stored.getItem, setItem: (...args) => {
    if (++writes === 2) throw new Error('second append failed')
    stored.setItem(...args)
  } }
  const helpers = { recordRoleChanges: (sink) => {
    for (const id of ['role-1', 'role-2']) sink.append({ event: createEvent({ id, type: 'people.role_assignment_changed', at: AT, payload: { assignmentId: id } }) })
  } }
  const build = (storage) => {
    const audit = createAuditLog({ storage })
    const dispatcher = createServiceEventDispatcher({ audit, helpers, readers: { people: () => decisionFor('role-changes') } })
    return { audit, dispatcher }
  }
  const first = build(failingStorage)
  assert.throws(() => first.dispatcher.record('people', 'decision-1'), { code: 'OWNER_AUDIT_UNAVAILABLE' })
  const restarted = build(stored)
  assert.deepEqual(restarted.dispatcher.record('people', 'decision-1'), { appended: 1, events: 2 })
  assert.deepEqual(restarted.dispatcher.record('people', 'decision-1'), { appended: 0, events: 2 })
  assert.equal(restarted.audit.entries().length, 2)
  assert.equal(restarted.audit.verifyStored().valid, true)
})