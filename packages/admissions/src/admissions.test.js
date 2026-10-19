import assert from 'node:assert/strict'
import test from 'node:test'
import { createAdmissionsReadHandlers, createAdmissionsService } from './index.js'

const service = createAdmissionsService()

test('admissions answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.match(reply.answer, /decision-ready/)
  assert.ok(reply.records.length > 0 && reply.citations.length > 0)
})

test('queue filters by stage and carries no applicant names', () => {
  const rows = service.queue({ stage: 'missing-documents' })
  assert.ok(rows.length > 0)
  assert.ok(rows.every((row) => row.stage === 'missing-documents' && row.missing.length === 1))
  assert.ok(rows.every((row) => !('name' in row)))
  assert.equal(service.missingDocuments().length, rows.length)
})

test('an application opens with its documents, decision and offer', () => {
  const admitted = service.queue({ stage: 'admitted' })[0]
  const file = service.application(admitted.id)
  assert.equal(file.decision.outcome, 'admit')
  assert.ok(file.offer)
  assert.equal(service.application('APP-0'), null)
})

test('reader load only counts open files', () => {
  const total = Object.values(service.readerLoad()).reduce((sum, count) => sum + count, 0)
  const open = service.queue().filter((row) => ['in-review', 'decision-ready', 'missing-documents'].includes(row.stage)).length
  assert.equal(total, open)
})

test('read handlers: the applicant projection omits reader assignment and the queue is capped and nameless', () => {
  const handlers = createAdmissionsReadHandlers()
  const status = handlers['highered.admissions.application-status']({ subject: 'P-0001' })
  assert.equal(status.found, true)
  assert.equal('readerId' in status, false)
  assert.deepEqual(handlers['highered.admissions.application-status']({ subject: 'nobody' }).found, false)
  const queue = handlers['highered.admissions.queue']
  assert.ok(queue.roles.includes('admissions-reader') && !queue.roles.includes('student'))
  const result = queue.run({ query: {} })
  assert.ok(result.rows.length <= 50)
  assert.doesNotMatch(JSON.stringify(result), /"(name|email)"/)
})
