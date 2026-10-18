import assert from 'node:assert/strict'
import test from 'node:test'
import { createParkingService } from './index.js'

const service = createParkingService()

test('parking answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
})

test('crowded lots match the registry answer', () => {
  const crowded = service.crowdedLots().map((lot) => lot.id)
  assert.deepEqual(crowded, service.answer().data.crowdedLots)
  assert.ok(service.crowdedLots(0).length === service.lots().length)
})

test('permits filter by lot and student', () => {
  const [first] = service.permits()
  assert.ok(service.permits({ lotId: first.lotId }).every((item) => item.lotId === first.lotId))
  assert.ok(service.permits({ studentId: first.studentId }).every((item) => item.studentId === first.studentId))
})

test('upcoming restrictions all end after the dataset date', () => {
  const restrictions = service.upcomingRestrictions()
  assert.ok(restrictions.length > 0 && restrictions.every((item) => item.endsAt > service.asOf))
})
