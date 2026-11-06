import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvent } from '../../../src/contracts/event.js'
import { DISCLOSURE_DECIDED_EVENT, decideDisclosure, disclosureDecidedEvent, recordDisclosureDecided, requestDisclosure } from './index.js'

const requested = () => requestDisclosure({ incidentId: 'I1', to: 'counseling', reason: 'private reason text', requestedBy: 'resp-1', at: '2026-11-06T09:00:00Z' }).request

test('a decided disclosure is an event with the incident, the recipient and the decision, and no reason text', () => {
  const approved = decideDisclosure(requested(), { approver: 'lead-1', approverRoles: ['safety-lead'], decision: 'approve', at: '2026-11-06T10:00:00Z' })
  assert.equal(approved.ok, true)
  const events = []
  const event = recordDisclosureDecided({ append: ({ event: next }) => events.push(next) }, approved.request)
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, DISCLOSURE_DECIDED_EVENT)
  assert.deepEqual(event.entityRefs, [{ type: 'incident', id: 'I1' }])
  assert.deepEqual(event.actor, { kind: 'person', id: 'lead-1' })
  assert.equal(event.payload.decision, 'approved')
  assert.equal(event.payload.to, 'counseling')
  assert.ok(event.payload.expiresAt)
  assert.doesNotMatch(JSON.stringify(event), /private reason|resp-1/)
  assert.equal(events.length, 1)
  const denied = decideDisclosure(requested(), { approver: 'lead-1', approverRoles: ['safety-lead'], decision: 'deny', at: '2026-11-06T10:00:00Z' })
  assert.equal(disclosureDecidedEvent(denied.request).payload.decision, 'denied')
  assert.equal('expiresAt' in disclosureDecidedEvent(denied.request).payload, false)
})

test('a disclosure event needs a decision and an audit log', () => {
  assert.throws(() => disclosureDecidedEvent(requested()), TypeError, 'a request still waiting has no decision to record')
  assert.throws(() => recordDisclosureDecided(null, { incidentId: 'I1', to: 'counseling', status: 'denied', decidedBy: 'lead-1', decidedAt: '2026-11-06T10:00:00Z' }), TypeError)
})
