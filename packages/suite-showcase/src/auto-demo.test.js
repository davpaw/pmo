import test from 'node:test'
import assert from 'node:assert/strict'
import { autoDemoLabel, normalizeAutoDemoIndex } from './auto-demo.js'

test('auto-demo navigation wraps cleanly and labels the active beat', () => {
  assert.equal(normalizeAutoDemoIndex(-1, 4), 3)
  assert.equal(normalizeAutoDemoIndex(4, 4), 0)
  assert.equal(normalizeAutoDemoIndex(2, 0), 0)
  assert.equal(autoDemoLabel(4, 4), '1 of 4')
})
