import test from 'node:test'
import assert from 'node:assert/strict'
import { copyToClipboard } from './clipboard.js'

test('copyToClipboard writes through navigator clipboard when available', async () => {
  const writes = []
  const ok = await copyToClipboard('uat-123', {
    clipboard: {
      async writeText(text) {
        writes.push(text)
      },
    },
    documentRef: null,
  })
  assert.equal(ok, true)
  assert.deepEqual(writes, ['uat-123'])
})

test('copyToClipboard returns false for blank values', async () => {
  assert.equal(await copyToClipboard('   ', { clipboard: null, documentRef: null }), false)
  assert.equal(await copyToClipboard('', { clipboard: null, documentRef: null }), false)
})
