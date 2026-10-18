import assert from 'node:assert/strict'
import test from 'node:test'
import { createProgramsService } from './index.js'

const service = createProgramsService()

test('programs answers from the synthetic dataset', () => {
  const reply = service.answer()
  assert.ok(reply.answer.length > 0 && reply.citations.length > 0)
})

test('revisions filter by status and each names a catalog course', () => {
  const all = service.revisions()
  assert.equal(all.length, 6)
  assert.ok(service.revisions({ status: 'proposed' }).every((item) => item.status === 'proposed'))
  assert.ok(all.every((item) => /^[A-Z]+\d+$/.test(item.courseId)))
})

test('impact counts students without listing them', () => {
  const [first] = service.revisions()
  const impact = service.impact(first.id)
  assert.equal(impact.students, impact.alreadyCompleted + impact.newlyRequired)
  assert.ok(!('studentIds' in impact))
  assert.equal(service.impact('CR-0'), null)
})

test('a plan lists core classes and an elective count', () => {
  const [first] = service.revisions()
  const plan = service.plan(first.majorName)
  assert.ok(plan.core.length > 0 && plan.core.length <= 12)
  assert.equal(typeof plan.electives, 'number')
  assert.deepEqual(service.plan('Not a major').core, [])
})
