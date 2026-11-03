import assert from 'node:assert/strict'
import test from 'node:test'
import { createHarness } from './test-harness.js'

test('the public transcript check is mounted without returning transcript contents', async () => {
  const seen = []
  const h = createHarness({ apiOptions: {
    transcriptVerificationHandler: ({ query }) => {
      seen.push(query.document)
      return { found: true, valid: true, documentId: 'tx-1', audit: { action: 'records.transcript_verified', documentId: 'tx-1', valid: true }, transcript: undefined }
    },
  } })
  const response = await h.call(null, 'POST', '/v1/records/transcript/verify', { body: { document: { documentId: 'tx-1' } } })
  assert.equal(response.status, 200)
  assert.deepEqual(seen, [{ documentId: 'tx-1' }])
  assert.equal(response.body.valid, true)
  assert.equal('transcript' in response.body, false)
  assert.equal('audit' in response.body, false)
  assert.equal(h.api.audit.query({ type: 'records.transcript_verified' }).length, 1)
})

test('the transcript check is absent unless a verifier is configured', async () => {
  const response = await createHarness().call(null, 'POST', '/v1/records/transcript/verify', { body: { document: {} } })
  assert.equal(response.status, 404)
})
