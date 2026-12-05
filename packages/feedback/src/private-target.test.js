import test from 'node:test'
import assert from 'node:assert/strict'
import { describeTarget } from './overlay.js'

const unreadable = extra => ({
  localName: 'h2',
  closest: () => null,
  querySelector: () => null,
  get textContent() { throw Error('private text read') },
  getAttribute() { throw Error('private attribute read') },
  ...extra,
})

test('private ancestors and nested private descendants are excluded before reading any labels or text', () => {
  assert.deepEqual(describeTarget(unreadable({ closest: () => ({}) })), { tag: 'h2' })
  assert.deepEqual(describeTarget(unreadable({ querySelector: () => ({}) })), { tag: 'h2' })
})
