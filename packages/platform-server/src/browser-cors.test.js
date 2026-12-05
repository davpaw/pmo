import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlatformServer } from './server.js'

async function fixture(t) {
  let calls = 0
  const server = createPlatformServer({ allowedOrigins: ['https://college.example'], api: { async handle() {
    calls++
    return { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: { authorized: true } }
  } } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  return { url: `http://127.0.0.1:${server.address().port}/v1/platform/auth/session`, calls: () => calls }
}
test('an exact allowed origin receives credentialed CORS on reads and preflights', async t => {
  const server = await fixture(t)
  for (const method of ['GET', 'OPTIONS']) {
    const response = await fetch(server.url, { method, headers: { origin: 'https://college.example', ...(method === 'OPTIONS' ? { 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } : {}) } })
    assert.equal(response.status, method === 'GET' ? 200 : 204)
    assert.equal(response.headers.get('access-control-allow-origin'), 'https://college.example')
    assert.equal(response.headers.get('access-control-allow-credentials'), 'true')
    assert.equal(response.headers.get('vary'), 'Origin')
  }
  assert.equal(server.calls(), 1, 'A preflight does not invoke the authenticated API.')
})
test('missing, unlisted, wildcard and lookalike origins receive no credential grant', async t => {
  const server = await fixture(t)
  for (const origin of [null, 'https://other.example', '*', 'https://college.example.evil.example', 'https://college.example/']) {
    for (const method of ['GET', 'OPTIONS']) {
      const response = await fetch(server.url, { method, headers: origin ? { origin } : {} })
      assert.equal(response.headers.get('access-control-allow-origin'), null)
      assert.equal(response.headers.get('access-control-allow-credentials'), null)
      if (method === 'OPTIONS') assert.equal(response.status, 403)
    }
  }
})
