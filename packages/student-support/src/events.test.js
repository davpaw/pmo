import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvent } from '../../../src/contracts/event.js'
import { CONSENT_RECORDED_EVENT, ROUTED_EVENT, caseRoutedEvent, consentRecordedEvent, createSupportReadHandlers, createSupportService, recordCaseRouting, recordConsentEvent, recordConsent } from './index.js'

const service = createSupportService()
const log = () => { const events = []; return { events, append: ({ event }) => events.push(event) } }
const open = service.tables.supportCases.filter((row) => row.status !== 'closed')
const routable = open.filter((row) => service.routeFor(row.id)?.handoff)

test('the routing read is role-gated and returns counts only', () => {
  const handler = createSupportReadHandlers(service)['highered.support.case-routing']
  assert.deepEqual(handler.roles, ['support-coach'])
  const { routing } = handler.run({})
  assert.equal(routing.open, open.length)
  assert.doesNotMatch(JSON.stringify(routing), /case-|S1\d{6}|stu-/)
})

test('every open case that can go on gets one valid routed event, with no intake detail', () => {
  const audit = log()
  assert.ok(routable.length > 0, 'the dataset has a case that can be routed')
  assert.equal(recordCaseRouting(service, audit), routable.length)
  for (const event of audit.events) {
    assert.deepEqual(validateEvent(event), [])
    assert.equal(event.type, ROUTED_EVENT)
    assert.deepEqual(Object.keys(event.payload).sort(), ['caseId', 'category', 'to', 'workUnit'])
  }
  assert.equal(new Set(audit.events.map((event) => event.id)).size, audit.events.length, 'one event per case')
})

test('a case held for consent is not routed until the student agrees', () => {
  const held = open.find((row) => service.routeFor(row.id)?.held === 'consent-needed')
  assert.ok(held, 'the dataset has a case waiting for consent')
  assert.equal(recordCaseRouting(service, log()), routable.length)
  const agreed = recordConsent([], { caseId: held.id, studentId: held.studentId, granted: true, at: '2099-01-01T00:00:00Z', by: held.studentId }, service.tables.supportCases)
  assert.equal(agreed.ok, true)
  const audit = log()
  assert.equal(recordCaseRouting(service, audit, { added: agreed.records }), routable.length + 1)
  assert.ok(audit.events.some((event) => event.payload.caseId === held.id))
})

test('a routed event needs a case that can be routed', () => {
  const held = open.find((row) => service.routeFor(row.id)?.held)
  assert.throws(() => caseRoutedEvent(service.routeFor(held.id), { studentId: held.studentId, at: '2026-10-18T00:00:00Z' }), TypeError)
  assert.throws(() => recordCaseRouting(service, null), TypeError)
})

test('a consent the student records becomes an event by the student, and withdrawing is another event', () => {
  const row = open[0]
  const given = recordConsent([], { caseId: row.id, studentId: row.studentId, granted: true, at: '2099-01-01T00:00:00Z', by: row.studentId }, service.tables.supportCases)
  const audit = log()
  const event = recordConsentEvent(audit, given.record)
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, CONSENT_RECORDED_EVENT)
  assert.deepEqual(event.actor, { kind: 'person', id: row.studentId })
  assert.equal(event.payload.granted, true)
  const withdrawn = recordConsent(given.records, { caseId: row.id, studentId: row.studentId, granted: false, at: '2099-01-02T00:00:00Z', by: row.studentId }, service.tables.supportCases)
  assert.notEqual(consentRecordedEvent(withdrawn.record).id, event.id)
  assert.equal(consentRecordedEvent(withdrawn.record).payload.granted, false)
  assert.equal(consentRecordedEvent({ ...given.record, source: 'intake' }).actor.kind, 'system')
  assert.equal(audit.events.length, 1)
})
