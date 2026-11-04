import assert from 'node:assert/strict'
import test from 'node:test'
import { createDocumentSigner } from './document-signer.js'

const KEY = 'records-document-key-for-tests-only-123456789'

test('the platform document signer signs and verifies without exposing its key', () => {
  const signer = createDocumentSigner(KEY, { keyId: 'records-2026' })
  const signature = signer.sign('official record')
  assert.deepEqual(Object.keys(signer).sort(), ['sign', 'verify'])
  assert.equal(signature.keyId, 'records-2026')
  assert.equal(signer.verify('official record', signature), true)
  assert.equal(signer.verify('changed record', signature), false)
  assert.equal(signer.verify('official record', { ...signature, keyId: 'other' }), false)
  assert.equal(signer.verify('official record', { ...signature, value: 'not-a-signature' }), false)
})

test('short keys and unsafe key ids are refused', () => {
  assert.throws(() => createDocumentSigner('short'), /at least 32 bytes/)
  assert.throws(() => createDocumentSigner(KEY, { keyId: '../secret' }), /key id is invalid/)
})
