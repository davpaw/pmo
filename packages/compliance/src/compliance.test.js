import assert from 'node:assert/strict'
import test from 'node:test'
import { createComplianceService } from './index.js'

const service = createComplianceService()

test('compliance answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
})

test('obligations filter by status and regulation', () => {
  assert.equal(service.obligations().length, 8)
  assert.ok(service.obligations({ regulation: 'FERPA' }).every((item) => item.regulation === 'FERPA'))
})

test('completion rolls attestations up per obligation without staff ids', () => {
  const rows = service.completion()
  assert.equal(rows.length, 8)
  assert.ok(rows.every((row) => row.assigned === row.complete + row.outstanding && !('staffId' in row)))
  assert.equal(rows.reduce((sum, row) => sum + row.assigned, 0), service.attestations().length)
})

test('dueBefore returns only obligations due by the cutoff', () => {
  assert.equal(service.dueBefore('2000-01-01T00:00:00.000Z').length, 0)
  assert.equal(service.dueBefore('2100-01-01T00:00:00.000Z').length, 8)
})
