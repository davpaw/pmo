import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudentIdService } from './index.js'

const service = createStudentIdService()

test('student ID answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
})

test('sync exceptions match the registry count and split by system', () => {
  const exceptions = service.syncExceptions()
  const { syncExceptions, bySystem } = service.answer().data
  assert.equal(exceptions.length, syncExceptions)
  for (const [system, count] of Object.entries(bySystem)) assert.equal(service.syncExceptions({ system }).length, count)
})

test('a credential opens by student and the photo queue filters', () => {
  const [{ studentId }] = service.tables.credentials
  assert.equal(service.credential(studentId).studentId, studentId)
  assert.equal(service.credential('S0'), null)
  const { photoStatus } = service.tables.credentials[0]
  assert.ok(service.photoQueue(photoStatus).every((row) => row.photoStatus === photoStatus))
})
