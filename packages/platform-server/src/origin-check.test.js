import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPlatformServer, mutationOriginAllowed } from './server.js'
import { ALLOWED_ORIGINS, OTHER_ORIGIN } from './origin-fixture.test-support.mjs'

async function fixture(t) {
  const seen = []
  const server = createPlatformServer({ allowedOrigins: [...ALLOWED_ORIGINS], api: { async handle({ method, path }) {
    seen.push(`${method} ${path}`)
    return { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: { ok: true } }
  } } })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve) }))
  const base = `http://127.0.0.1:${server.address().port}`
  const send = (method, path, headers = {}, form = false) => fetch(base + path, {
    method, headers: { ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : { 'content-type': 'application/json' }), ...headers },
    body: method === 'GET' ? undefined : form ? 'iss=x' : '{}', redirect: 'manual',
  })
  return { send, seen }
}
const MUTATING = ['POST', 'PUT', 'PATCH', 'DELETE']

test('mutating routes accept every configured origin, with or without Sec-Fetch-Site', async (t) => {
  const { send } = await fixture(t)
  for (const method of MUTATING) for (const origin of ALLOWED_ORIGINS) for (const site of [undefined, 'same-site', 'cross-site']) {
    const response = await send(method, '/v1/platform/state/key', { origin, ...(site ? { 'sec-fetch-site': site } : {}) })
    assert.equal(response.status, 200, `${method} ${origin} ${site}`)
  }
})

test('mutating routes accept clients that send neither Origin nor Sec-Fetch-Site, and same-origin or user-initiated requests', async (t) => {
  const { send } = await fixture(t)
  for (const method of MUTATING) {
    assert.equal((await send(method, '/v1/platform/state/key')).status, 200)
    assert.equal((await send(method, '/v1/platform/state/key', { 'sec-fetch-site': 'same-origin' })).status, 200)
    assert.equal((await send(method, '/v1/platform/state/key', { 'sec-fetch-site': 'none' })).status, 200)
    assert.equal((await send(method, '/v1/platform/state/key', { origin: 'http://127.0.0.1:1', 'sec-fetch-site': 'same-origin' })).status, 200)
  }
})

test('mutating routes refuse a cross-site Origin or Sec-Fetch-Site and never reach the API', async (t) => {
  const { send, seen } = await fixture(t)
  const refused = [
    { origin: OTHER_ORIGIN }, { origin: OTHER_ORIGIN, 'sec-fetch-site': 'cross-site' }, { origin: OTHER_ORIGIN, 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'unexpected' },
    { origin: 'null' }, { origin: `${ALLOWED_ORIGINS[0]}.${OTHER_ORIGIN.slice(8)}` }, { origin: `${ALLOWED_ORIGINS[0]}/` },
    { origin: ALLOWED_ORIGINS[0].replace('https', 'http') }, { origin: '*' },
  ]
  for (const method of MUTATING) for (const headers of refused) {
    const response = await send(method, '/v1/platform/state/key', headers)
    assert.equal(response.status, 403, `${method} ${JSON.stringify(headers)}`)
    assert.equal((await response.json()).error.code, 'ORIGIN_NOT_ALLOWED')
  }
  assert.deepEqual(seen, [])
  // Reads are not mutations: the check does not apply (CORS still withholds the response from the other site).
  assert.equal((await send('GET', '/v1/platform/auth/session', { origin: OTHER_ORIGIN, 'sec-fetch-site': 'cross-site' })).status, 200)
})

test('only the LTI login and launch posts, which an LMS sends from its own site, are exempt', async (t) => {
  const { send, seen } = await fixture(t)
  const cross = { origin: 'https://lms.example', 'sec-fetch-site': 'cross-site' }
  assert.equal((await send('POST', '/v1/platform/lti/login', cross, true)).status, 200)
  assert.equal((await send('POST', '/v1/platform/lti/launch', cross, true)).status, 200)
  assert.deepEqual(seen, ['POST /v1/platform/lti/login', 'POST /v1/platform/lti/launch'])
  // Nothing beside those two: the link confirmation form, the same-site form, is checked, and so is a look-alike path.
  for (const path of ['/v1/platform/lti/link/confirm', '/v1/platform/lti/links', '/v1/platform/lti/launch/', '/v1/platform/lti/login/x']) {
    assert.equal((await send('POST', path, cross, path.endsWith('confirm'))).status, 403, path)
  }
})

test('the decision rule on its own', () => {
  const base = { method: 'POST', path: '/v1/x', allowedOrigins: [...ALLOWED_ORIGINS] }
  assert.equal(mutationOriginAllowed({ ...base, method: 'GET', origin: OTHER_ORIGIN, fetchSite: 'cross-site' }), true)
  assert.equal(mutationOriginAllowed({ ...base, origin: ALLOWED_ORIGINS[1] }), true)
  assert.equal(mutationOriginAllowed({ ...base, origin: OTHER_ORIGIN }), false)
  assert.equal(mutationOriginAllowed({ ...base, origin: OTHER_ORIGIN, allowedOrigins: [] }), false)
  assert.equal(mutationOriginAllowed({ ...base, fetchSite: 'cross-site' }), false)
  assert.equal(mutationOriginAllowed(base), true)
})

test('every origin the suite policy lets it call is one this fixture allows', () => {
  const config = JSON.parse(readFileSync(new URL('../../ui-suite/vercel.json', import.meta.url), 'utf8'))
  const csp = config.headers.flatMap((rule) => rule.headers).find((header) => header.key === 'Content-Security-Policy').value
  const connect = csp.split(';').map((part) => part.trim().split(/\s+/)).find(([name]) => name === 'connect-src').slice(1)
  for (const source of connect.filter((item) => item !== "'self'")) assert.ok(ALLOWED_ORIGINS.includes(source), `${source} is a connect-src origin the server does not allow`)
})
