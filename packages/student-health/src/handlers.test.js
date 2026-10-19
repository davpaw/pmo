import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudentHealthReadHandlers, createStudentHealthService } from './index.js'

const service = createStudentHealthService()
const handler = createStudentHealthReadHandlers(service)['highered.student-health.immunization']

test('the immunization answer is status and wording only', () => {
  const [row] = service.overdue()
  const answer = handler({ subject: row.studentId })
  assert.equal(answer.found, true)
  assert.equal(answer.cleared, false)
  assert.deepEqual(Object.keys(answer).sort(), ['cleared', 'found', 'intakeStatus', 'message', 'routedTo'])
  assert.equal(handler({ subject: 'S0' }).found, false)
})

test('a student whose intake is complete is told they are cleared', () => {
  const done = service.tables.healthIntakes.find((row) => row.intakeStatus === 'complete')
  assert.equal(handler({ subject: done.studentId }).cleared, true)
})
