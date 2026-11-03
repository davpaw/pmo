import test from 'node:test'
import assert from 'node:assert/strict'
import { createSnapshotMiddleware } from './snapshot-http.js'

const request = async (changes = {}) => {
  let reads = 0; let body = ''
  const res = { statusCode: 200, setHeader() {}, end(text) { body = text } }
  const middleware = createSnapshotMiddleware({ root: '/unused', read: async ({ stepId }) => { reads++; return { stepId, facts: { git: { clean: false } } } } })
  await middleware({ url: '/api/pmo/snapshot?step=6.1.21', method: 'GET', headers: { host: 'localhost:5199' }, ...changes }, res, () => assert.fail('unexpected next'))
  return { status: res.statusCode, body: JSON.parse(body), reads }
}
test('snapshot endpoint is read-only, validates scope and rejects cross-origin access', async () => {
  assert.equal((await request()).body.stepId, '6.1.21')
  for (const headers of [{ host: 'localhost:5199', origin: 'https://other.example' }, { origin: 'malformed' }]) {
    const result = await request({ headers }); assert.equal(result.status, 403); assert.equal(result.reads, 0)
  }
  assert.equal((await request({ method: 'POST' })).status, 405)
  assert.equal((await request({ url: '/api/pmo/snapshot?step=../../.env' })).status, 400)
})
