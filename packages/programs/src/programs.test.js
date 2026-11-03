import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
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

test('impact includes transfer equivalents, waivers and students changing into the major', () => {
  const dataset = defaultDataset()
  const first = dataset.tables.curriculumRevisions[0]
  const outsider = dataset.tables.students.find((student) => student.major !== first.majorName)
  const adjusted = createProgramsService(dataset, {
    transferCredits: [{ studentId: outsider.id, equivalentCourseId: first.courseId, status: 'accepted' }],
    majorChanges: [{ studentId: outsider.id, toMajor: first.majorName, status: 'requested' }],
  }).impact(first.id)
  assert.ok(adjusted.changingMajor >= 1)
  assert.ok(adjusted.transferOrWaiver >= 1)
  assert.equal(adjusted.students, adjusted.alreadyCompleted + adjusted.newlyRequired)
})

test('dropped and re-credited requirements report their distinct effects', () => {
  const dataset = defaultDataset()
  const base = dataset.tables.curriculumRevisions[0]
  const dropped = { ...base, id: 'DROP-1', operation: 'drop', change: `Drop ${base.courseId}` }
  const recredited = { ...base, id: 'RECREDIT-1', operation: 'recredit', change: `Re-credit ${base.courseId}` }
  const service = createProgramsService(dataset, { revisions: [dropped, recredited] })
  assert.equal(service.impact(dropped.id).requirementsDropped, service.impact(dropped.id).students)
  assert.equal(service.impact(dropped.id).newlyRequired, 0)
  assert.equal(service.impact(recredited.id).requirementsRecredited, service.impact(recredited.id).alreadyCompleted)
})
