import test from 'node:test'
import assert from 'node:assert/strict'
import { MODULE_WORKSPACE_OPENED, createEventBackbone, createEventLog, createMemoryStorage, recordModuleWorkspaceOpened } from '@highered/demo-state'
import { createScreensMetric } from '@highered/intent-experience'
import { createStudentWorkspaceVisitObserver } from './index.js'

const fixture = () => {
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  const observe = createStudentWorkspaceVisitObserver({ record: (visit) => recordModuleWorkspaceOpened({ ...visit, backbone }) })
  return { observe, events: () => backbone.events() }
}
test('opening a student workspace writes a usable event and a recorded metric', () => {
  const { observe, events } = fixture()
  observe({ route: 'student/registration', actorId: 'stu-1' })
  assert.equal(events().length, 1)
  assert.equal(events()[0].type, MODULE_WORKSPACE_OPENED)
  assert.deepEqual(events()[0].payload, { via: 'module', moduleId: 'student-registration', task: 'status.check', screensUsed: 1 })
  assert.deepEqual(events()[0].actor, { kind: 'person', id: 'stu-1' })
  const metric = createScreensMetric({ events })
  assert.equal(metric.summary().basis, 'recorded')
  metric.record({ task: 'proposal.approve', via: 'inbox' })
  assert.equal(metric.summary().basis, 'mixed')
})
test('redraws and child tabs do not duplicate visits; leaving, returning and changing actor do', () => {
  const { observe, events } = fixture()
  for (const route of ['student/records', 'student/records', 'student/records/1']) observe({ route, actorId: 'one' })
  assert.equal(events().length, 1)
  observe({ route: 'overview', actorId: 'one' })
  observe({ route: 'student/records', actorId: 'one' })
  observe({ route: 'student/records', actorId: 'two' })
  observe({ route: 'student/support', actorId: 'two' })
  assert.equal(events().length, 4)
  assert.equal(events().at(-1).payload.task, 'question.answer')
})
test('denied, unknown and non-workspace routes do not record a visit', () => {
  const { observe, events } = fixture()
  for (const route of ['student', 'student/unknown', 'institution/records', 'student/__proto__', 'inbox']) observe({ route })
  observe({ route: 'student/records', accessible: false })
  assert.deepEqual(events(), [])
})
test('a failed event write cannot interrupt opening or cause a retry on every redraw', () => {
  let writes = 0
  const observe = createStudentWorkspaceVisitObserver({ record() { writes++; throw new Error('offline') } })
  assert.doesNotThrow(() => observe({ route: 'student/records' }))
  assert.doesNotThrow(() => observe({ route: 'student/records' }))
  assert.equal(writes, 1)
  assert.doesNotThrow(() => observe({ route: 'student/support' }))
  assert.equal(writes, 2)
})
