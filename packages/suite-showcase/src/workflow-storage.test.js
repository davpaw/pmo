import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorkflowStorage } from './workflow-storage.js'

const reviewed = { openIndex: 1, completedIds: ['student-success:step-1'] }

test('invalid top-level or role data is normalized without blocking rendering', () => {
  for (const raw of ['null', '[]', '7', '{bad', '{"student-success":null}', '{"student-success":[]}']) {
    const store = createWorkflowStorage({ getStorage: () => ({ getItem: () => raw }) })
    assert.deepEqual(store.read('student-success'), { openIndex: 0, completedIds: [] })
  }
})

test('blocked writes keep review/reset usable and retry persists all page changes', () => {
  let raw = '{}'; let blocked = true
  const storage = { getItem: () => raw, setItem: (key, value) => { if (blocked) throw new Error('quota'); raw = value } }
  const store = createWorkflowStorage({ getStorage: () => storage })
  assert.equal(store.save('student-success', reviewed).persisted, false)
  assert.deepEqual(store.read('student-success'), reviewed)
  assert.equal(store.isTemporary(), true)
  store.save('student-success', { openIndex: 0, completedIds: [] })
  assert.deepEqual(store.read('student-success').completedIds, [])
  store.save('admissions-yield', { openIndex: 1, completedIds: ['admissions-yield:step-1'] })
  blocked = false
  assert.equal(store.save('student-success', reviewed).persisted, true)
  assert.equal(store.isTemporary(), false)
  assert.deepEqual(JSON.parse(raw)['admissions-yield'].completedIds, ['admissions-yield:step-1'])
  assert.deepEqual(createWorkflowStorage({ getStorage: () => storage }).read('student-success'), reviewed)
})

test('denied sessionStorage access supports memory-only review and reset', () => {
  const store = createWorkflowStorage({ getStorage: () => { throw new Error('SecurityError') } })
  assert.deepEqual(store.read('student-success').completedIds, [])
  assert.equal(store.save('student-success', reviewed).persisted, false)
  assert.deepEqual(store.read('student-success'), reviewed)
  store.save('student-success', {})
  assert.deepEqual(store.read('student-success').completedIds, [])
})
