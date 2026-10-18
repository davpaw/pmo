import assert from 'node:assert/strict'
import test from 'node:test'
import { createSafetyService } from './index.js'

const service = createSafetyService()

test('safety answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
})

test('incident rows are restricted projections', () => {
  const rows = service.openIncidents()
  assert.ok(rows.length > 0)
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ['disclosure', 'followUpDueAt', 'id', 'responderId', 'severity', 'status'])
    assert.equal(row.disclosure, 'restricted')
  }
})

test('overdue follow-ups are a subset of open incidents and fall before the dataset date', () => {
  const open = new Set(service.openIncidents().map((row) => row.id))
  const overdue = service.overdueFollowUps()
  assert.ok(overdue.every((row) => open.has(row.id) && row.followUpDueAt < service.asOf))
})

test('open incidents match the registry answer', () => {
  assert.deepEqual(service.openIncidents().map((row) => row.id), service.answer().data.open.map((row) => row.id))
})

test('responder load sums to the open count', () => {
  const total = Object.values(service.responderLoad()).reduce((sum, count) => sum + count, 0)
  assert.equal(total, service.openIncidents().length)
  assert.ok(service.openIncidents({ severity: 'low' }).every((row) => row.severity === 'low'))
})
