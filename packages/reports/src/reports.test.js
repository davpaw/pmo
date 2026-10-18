import assert from 'node:assert/strict'
import test from 'node:test'
import { createReportsService } from './index.js'

const service = createReportsService()

test('reports answer with aggregates only', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
  assert.doesNotMatch(JSON.stringify(reply), /S1\d{6}|E0\d{4}/)
})

test('the trend has nine terms and changes sum to the span', () => {
  const trend = service.enrollmentTrend()
  assert.equal(trend.length, 9)
  const changes = service.headcountChange()
  assert.equal(changes.reduce((sum, row) => sum + row.change, 0), trend.at(-1).headcount - trend[0].headcount)
})

test('freshness names the dataset and its fixed date', () => {
  const { asOf, dataset } = service.freshness()
  assert.equal(asOf, '2026-10-18T14:00:00.000Z')
  assert.match(dataset, /^highered-synthetic-/)
})
