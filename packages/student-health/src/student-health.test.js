import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudentHealthService } from './index.js'

const service = createStudentHealthService()

test('health answers with aggregates only', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0)
  assert.doesNotMatch(JSON.stringify(reply), /S1\d{6}/)
})

test('summary matches the registry answer', () => {
  const summary = service.summary()
  assert.deepEqual(summary, service.answer().data)
  assert.equal(Object.values(summary.byStatus).reduce((sum, count) => sum + count, 0), 389)
})

test('status rows hold no clinical detail', () => {
  const [row] = service.overdue()
  assert.deepEqual(Object.keys(row).sort(), ['immunizationCleared', 'intakeStatus', 'routedTo', 'studentId'])
  assert.equal(service.overdue().length, service.summary().byStatus.overdue)
  assert.equal(service.status(row.studentId).intakeStatus, 'overdue')
  assert.equal(service.status('S0'), null)
})
