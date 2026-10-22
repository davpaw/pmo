import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { validateEvent } from '../../../src/contracts/event.js'
import {
  EVENT_LOG_KEY, EXPERIENCE_EVENT_TYPES, MODULE_WORKSPACE_OPENED, createEventBackbone, createEventLog, createMemoryStorage,
  getEventLog, getStorageEntry, recordModuleWorkspaceOpened,
} from './index.js'

let backbone
beforeEach(() => { backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) }) })

test('opening a module workspace writes a valid via-module event', () => {
  const event = recordModuleWorkspaceOpened({ moduleId: 'student-registration', task: 'status.check', actorId: 'stu-1', screensUsed: 2, backbone, at: '2026-10-21T09:00:00.000Z' })
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, MODULE_WORKSPACE_OPENED)
  assert.deepEqual(event.entityRefs, [{ type: 'module', id: 'student-registration' }])
  assert.deepEqual(event.actor, { kind: 'person', id: 'stu-1' })
  assert.deepEqual(event.payload, { via: 'module', moduleId: 'student-registration', task: 'status.check', screensUsed: 2 })
  assert.deepEqual(backbone.events({ type: 'experience.*' }), [event])
})

test('an anonymous visit is recorded as a system actor, and a bad visit is refused', () => {
  assert.equal(recordModuleWorkspaceOpened({ moduleId: 'catalog', task: 'question.answer', backbone }).actor.kind, 'system')
  assert.throws(() => recordModuleWorkspaceOpened({ task: 'x', backbone }), /module id/)
  assert.throws(() => recordModuleWorkspaceOpened({ moduleId: 'catalog', backbone }), /task/)
  assert.throws(() => recordModuleWorkspaceOpened({ moduleId: 'catalog', task: 'x', screensUsed: 0, backbone }), /screensUsed/)
  assert.equal(backbone.count(), 1)
})

test('every experience event type is a valid event type and is written to the registered event log', () => {
  for (const type of EXPERIENCE_EVENT_TYPES) {
    assert.deepEqual(validateEvent({ schemaVersion: '2026-10-17.event.v1', id: 'e1', type, actor: { kind: 'system' }, at: '2026-10-21T09:00:00.000Z', entityRefs: [] }), [], type)
  }
  assert.equal(getStorageEntry(EVENT_LOG_KEY).class, 'system')
})

test('the shared log is the default destination', () => {
  const before = getEventLog({ type: MODULE_WORKSPACE_OPENED }).length
  recordModuleWorkspaceOpened({ moduleId: 'catalog', task: 'question.answer' })
  assert.equal(getEventLog({ type: MODULE_WORKSPACE_OPENED }).length, before + 1)
})
