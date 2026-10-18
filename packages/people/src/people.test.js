import assert from 'node:assert/strict'
import test from 'node:test'
import { createPeopleService } from './index.js'

const service = createPeopleService()

test('people answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
})

test('pending approvals match the registry answer', () => {
  const pending = service.pendingApprovals()
  assert.ok(pending.length > 0 && pending.every((item) => item.status === 'pending-approval'))
  assert.deepEqual(pending.map((item) => item.id), service.answer().data.pending)
})

test('assignments filter by role and staff member', () => {
  const advisors = service.assignments({ role: 'advisor' })
  assert.ok(advisors.length > 0 && advisors.every((item) => item.role === 'advisor'))
  const [first] = service.assignments()
  assert.ok(service.assignments({ staffId: first.staffId }).every((item) => item.staffId === first.staffId))
})

test('advisor relationships expire by date and conflicts come back as a list', () => {
  assert.equal(service.expiringAdvisorRelationships('2000-01-01').length, 0)
  assert.equal(service.expiringAdvisorRelationships('2100-01-01').length, 12)
  assert.ok(Array.isArray(service.separationConflicts()))
})
