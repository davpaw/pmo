import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiClient } from './api-client.js'

test('origin and platform-endpoint settings resolve session and sign-in routes exactly once', async () => {
  for (const [url, root] of [
    ['http://localhost:8787', 'http://localhost:8787'],
    ['http://localhost:8787/v1/platform', 'http://localhost:8787'],
    ['http://localhost:8787/v1/platform/', 'http://localhost:8787'],
    ['https://college.example/highered/v1/platform/', 'https://college.example/highered'],
  ]) {
    let requested
    const client = createApiClient({ url, development: true, returnPath: '/#/atlas', fetchImpl: async path => {
      requested = path
      return { status: 401, json: async () => ({ error: { code: 'AUTHENTICATION_REQUIRED' } }) }
    } })
    const response = await client.request('/v1/platform/auth/session')
    assert.equal(requested, `${root}/v1/platform/auth/session`)
    assert.equal(response.status, 401)
    const login = new URL(client.loginUrl)
    assert.equal(`${login.origin}${login.pathname}`, `${root}/v1/platform/auth/sign-in`)
    assert.equal(login.searchParams.get('returnTo'), '/#/atlas')
  }
})

test('credentials are confined to loopback development and responses retain refusal states', async () => {
  for (const options of [{ url: 'https://college.example', devToken: 'example' }, { url: 'https://college.example', devToken: 'example', development: true }, { url: 'http://college.example', development: true }, { url: 'https://user:pass@college.example' }]) assert.throws(() => createApiClient(options))
  let request
  const client = createApiClient({ url: 'http://localhost:8787', development: true, devToken: 'example', fetchImpl: async (url, options) => { request = { url, ...options }; return { status: 403, json: async () => ({ error: { code: 'STEP_UP_REQUIRED' } }) } } })
  assert.equal((await client.request('/v1/platform/auth/session')).status, 403)
  assert.equal(request.headers.authorization, 'Bearer example')
  assert.equal(request.credentials, 'include')
  assert.equal(request.redirect, 'error')
  await assert.rejects(client.request('//other.example/v1/'))
})

test('network and malformed response failures never retry a write', async () => {
  let calls = 0
  const client = createApiClient({ url: 'https://college.example', fetchImpl: async () => { calls++; throw Error('private transport details') } })
  const response = await client.request('/v1/platform/consent', { method: 'PUT', body: { scopes: [] } })
  assert.equal(calls, 1)
  assert.equal(response.status, 0)
  assert.doesNotMatch(JSON.stringify(response), /private transport/)
})
