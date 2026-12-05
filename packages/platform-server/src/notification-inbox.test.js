import test from 'node:test'
import assert from 'node:assert/strict'
import { createNotifier, NOTIFY_STORE } from './notifications.js'
const proposal = { id: 'notice-proposal', status: 'approved', intent: { subject: { id: 'student-a' } }, facts: { requestedBy: { id: 'student-a' } }, history: [{ status: 'approved', at: '2026-11-27T12:00:00Z' }], payload: { private: 'must-never-leak' } }
const rig = () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  const options = { storage, records: () => [proposal], now: () => '2026-11-27T12:01:00Z' }
  return { storage, values, options, notifier: createNotifier(options) }
}
test('in-app outcomes need no delivery preference and receipts survive restart without crossing subjects', () => {
  const { notifier, options } = rig()
  const notices = notifier.inbox('student-a')
  assert.equal(notices.length, 1)
  assert.deepEqual(notifier.inbox('student-b'), [])
  assert.doesNotMatch(JSON.stringify(notices), /must-never-leak|destination|personId/)
  assert.throws(() => notifier.markRead('student-b', notices[0].id), error => error.code === 'NOTIFICATION_NOT_FOUND')
  const first = notifier.markRead('student-a', notices[0].id)
  assert.ok(first.readAt)
  const restarted = createNotifier(options)
  assert.deepEqual(restarted.markRead('student-a', notices[0].id), first)
})
test('a failed receipt save reports failure and does not mark the notice read in memory', () => {
  const { notifier, storage } = rig()
  const id = notifier.inbox('student-a')[0].id
  storage.setItem = () => { throw Error('disk failed') }
  assert.throws(() => notifier.markRead('student-a', id), error => error.code === 'NOTIFICATION_STORAGE_UNAVAILABLE')
  assert.equal(notifier.inbox('student-a')[0].readAt, null)
})
test('corrupt stored receipt metadata fails closed', () => {
  const { values, options } = rig()
  values.set(NOTIFY_STORE, JSON.stringify({ startedAt: '2026-11-27', preferences: {}, messages: {}, receipts: { person: { notice: false } } }))
  assert.throws(() => createNotifier(options), /receipt store is unreadable/)
})
