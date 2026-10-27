import test from 'node:test'
import assert from 'node:assert/strict'
import { MODULE_WORKSPACE_OPENED, createEventBackbone, createEventLog, createMemoryStorage, recordModuleWorkspaceOpened } from '@highered/demo-state'
import { createScreensMetric } from '@highered/intent-experience'
import { loadServiceCards } from './service-packages.js'
import { createShowcaseWorkspaceVisitObserver } from './workspace-visits.js'

test('displayed service workspaces record visits once, and metric baselines become recorded or mixed', async () => {
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  const observe = createShowcaseWorkspaceVisitObserver({ record: (visit) => recordModuleWorkspaceOpened({ ...visit, backbone }) })
  const cards = await loadServiceCards('admissions-yield')
  observe('admissions-yield') // loading placeholders are not workspace visits
  assert.equal(backbone.events().length, 0)
  observe('admissions-yield', cards)
  observe('admissions-yield', cards) // hydration/theme/workflow redraw
  const events = backbone.events()
  assert.equal(events.length, 4)
  assert.ok(events.every((event) => event.type === MODULE_WORKSPACE_OPENED))
  assert.equal(events.find((event) => event.payload.moduleId === 'reports').payload.task, 'metrics.review')
  const metric = createScreensMetric({ events: () => backbone.events() })
  assert.equal(metric.summary().basis, 'recorded')
  metric.record({ task: 'program-change.request', via: 'intent' })
  assert.equal(metric.summary().basis, 'mixed')
  observe('student-success')
  observe('admissions-yield', cards) // returning to a role reopens its workspaces
  assert.equal(backbone.events().length, 8)
})
test('failed or unexpected cards do not count as opened; an event failure never blocks other cards', async () => {
  const cards = await loadServiceCards('admissions-yield')
  const writes = []
  const observe = createShowcaseWorkspaceVisitObserver({ record(visit) { writes.push(visit); throw new Error('write failed') } })
  const visible = [...cards.map((card) => card.id === 'recruiting' ? { ...card, status: 'unavailable' } : card), { id: 'other', status: 'ready' }]
  assert.doesNotThrow(() => observe('admissions-yield', visible))
  assert.deepEqual(writes.map((visit) => visit.moduleId), ['admissions', 'enrollment', 'reports'])
  assert.doesNotThrow(() => observe('admissions-yield', visible))
  assert.equal(writes.length, 3)
  observe('nobody', cards)
  assert.equal(writes.length, 3)
})
