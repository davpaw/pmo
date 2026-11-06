import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvent } from '../../../src/contracts/event.js'
import { DEFAULT_REVIEW_RULE, ROLE_ASSIGNMENT_CHANGED_EVENT, certifyReview, createPeopleDirectory, createPeopleReadHandlers, createPeopleService, decideRoleRequest, recordRoleChanges, roleChangeEvents } from './index.js'

const service = createPeopleService()
const rows = service.tables.roleAssignments.map((row) => ({ ...row }))
const log = () => { const events = []; return { events, append: ({ event }) => events.push(event) } }
const at = '2026-10-18T10:00:00Z'

test('the review schedule read is role-gated and names no person', () => {
  const handler = createPeopleReadHandlers(createPeopleDirectory(service))['highered.people.review-schedule']
  assert.deepEqual(handler.roles, ['institution-admin', 'department-admin'])
  const answer = handler.run({})
  assert.deepEqual(answer.rule, DEFAULT_REVIEW_RULE)
  assert.ok(answer.schedule.length > 0)
  assert.equal(typeof answer.expired, 'number')
  assert.equal(typeof answer.expiring, 'number')
  assert.doesNotMatch(JSON.stringify(answer), /staff-|"staffId"|@/)
})

test('the directory follows the cadence an institution sets', () => {
  const quick = createPeopleDirectory(service, { reviewRule: { intervalDays: 30, graceDays: 0 } })
  const slow = createPeopleDirectory(service, { reviewRule: { intervalDays: 365, graceDays: 30 } })
  const due = (directory) => directory.schedule().filter((item) => item.state !== 'current').length
  assert.ok(due(quick) >= due(slow))
  assert.deepEqual(quick.reviewRule, { intervalDays: 30, graceDays: 0 })
})

test('a decision on a role request becomes one role-assignment event from the change record', () => {
  const pending = { id: 'req-1', staffId: 'staff-x', role: 'advisor', scope: 'Registrar', status: 'pending-approval' }
  const decided = decideRoleRequest([pending], { id: 'req-1', decision: 'approve', by: 'access-admin', at })
  assert.equal(decided.ok, true)
  const audit = log()
  assert.equal(recordRoleChanges(audit, decided.change), 1)
  const [event] = audit.events
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, ROLE_ASSIGNMENT_CHANGED_EVENT)
  assert.deepEqual(event.entityRefs, [{ type: 'staff', id: 'staff-x' }])
  assert.deepEqual(event.payload, { assignmentId: 'req-1', role: 'advisor', scope: 'Registrar', from: 'pending-approval', to: 'active' })
  assert.deepEqual(roleChangeEvents(decided.change)[0].id, event.id, 'the same change has the same id')
})

test('a certification emits an event only for what it revoked, not for what it kept', () => {
  const scope = rows.find((row) => row.status === 'active').scope
  const active = rows.filter((row) => row.scope === scope && row.status === 'active')
  const keep = active.slice(1).map((row) => row.id)
  const revoke = [active[0].id]
  const result = certifyReview(rows, { scope, keep, revoke, by: 'someone-outside', at })
  assert.equal(result.ok, true)
  assert.equal(result.changes.length, active.length)
  const events = roleChangeEvents(result.changes)
  assert.equal(events.length, 1)
  assert.equal(events[0].payload.to, 'revoked')
  assert.equal(events[0].payload.assignmentId, active[0].id)
  assert.equal(recordRoleChanges(log(), result.changes), 1)
})

test('recording role changes needs an audit log', () => {
  assert.throws(() => recordRoleChanges(null, []), TypeError)
  assert.deepEqual(roleChangeEvents([]), [])
})
