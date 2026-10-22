import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { EDFI_SETUP, ED_FI_MAX_PAGE_SIZE, EdFiError, createEdFiClient, credentialsFromEnv } from './sis-edfi-client.js'
import { createEdFiMock } from './sis-edfi-mock.js'

const rows = (count) => Array.from({ length: count }, (_, index) => ({ id: String(index), sessionName: `S${index}` }))
const creds = () => ({ clientId: 'mock-client', clientSecret: 'mock-secret' })
const make = (options = {}, mockOptions = {}) => {
  const mock = createEdFiMock({ data: { sessions: rows(5), students: [] }, basePath: '/api', ...mockOptions })
  const sleeps = []
  const client = createEdFiClient({ baseUrl: 'https://sis.example.edu/api', credentials: creds, fetchImpl: mock.fetch, sleep: async (ms) => { sleeps.push(ms) }, ...options })
  return { mock, client, sleeps }
}

test('the base URL must be https (or loopback), without credentials, query or fragment', () => {
  const build = (baseUrl) => () => createEdFiClient({ baseUrl, credentials: creds, fetchImpl: () => {} })
  assert.throws(build('http://sis.example.edu/api'), /https/)
  assert.throws(build('https://user:pass@sis.example.edu/api'), /credentials/)
  assert.throws(build('https://sis.example.edu/api?x=1'), /query/)
  assert.throws(build('not a url'), /absolute/)
  assert.doesNotThrow(build('http://localhost:8080/api'))
  assert.doesNotThrow(build('https://sis.example.edu/api/'))
})

test('pages are read with limit and offset until a short page, and the token is requested once', async () => {
  const { mock, client } = make({ pageSize: 2 })
  const all = await client.list('sessions')
  assert.equal(all.length, 5)
  assert.deepEqual(mock.calls.filter((call) => call.path.endsWith('/sessions')).map((call) => [call.query.limit, call.query.offset]), [['2', '0'], ['2', '2'], ['2', '4']])
  assert.equal(mock.tokensIssued(), 1)
})

test('the page size is bounded by what the API allows', async () => {
  assert.equal(make({ pageSize: 99999 }).client.pageSize, ED_FI_MAX_PAGE_SIZE)
  assert.equal(make({ pageSize: 0 }).client.pageSize, 100)
})

test('a resource outside the allow-list is refused before any request', async () => {
  const { mock, client } = make()
  await assert.rejects(client.list('staffs'), RangeError)
  await assert.rejects(client.deletedIds('../oauth/token'), RangeError)
  assert.equal(mock.calls.length, 0)
})

test('an expired token is refreshed once and the request repeated', async () => {
  const { mock, client } = make()
  await client.list('sessions')
  mock.expireTokens()
  assert.equal((await client.list('sessions')).length, 5)
  assert.equal(mock.tokensIssued(), 2)
})

test('a token is reused until it is about to expire, then renewed', async () => {
  let clock = 0
  const { mock, client } = make({ now: () => clock }, { tokenLifetimeSeconds: 120 })
  await client.list('sessions')
  clock = 30_000
  await client.list('sessions')
  assert.equal(mock.tokensIssued(), 1)
  clock = 61_000
  await client.list('sessions')
  assert.equal(mock.tokensIssued(), 2)
})

test('HTTP 429 and 503 are retried with a delay, honouring Retry-After', async () => {
  const { client, sleeps } = make({}, { faults: [{ match: /\/sessions$/, status: 429, times: 1, headers: { 'retry-after': '2' } }, { match: /\/sessions$/, status: 503, times: 1 }] })
  assert.equal((await client.list('sessions')).length, 5)
  assert.deepEqual(sleeps, [2000, 500])
})

test('retries are bounded, and the failure says which resource and status but nothing else', async () => {
  const { client } = make({ maxRetries: 2 }, { faults: [{ match: /\/sessions$/, status: 503, times: 10 }] })
  const error = await client.list('sessions').catch((caught) => caught)
  assert.ok(error instanceof EdFiError)
  assert.equal(error.status, 503)
  assert.equal(error.resource, 'sessions')
  assert.doesNotMatch(error.message, /mock-secret|mock-client|Basic|Bearer|limit=/)
})

test('rejected credentials stop the run and never appear in the error', async () => {
  const { client } = make({ credentials: () => ({ clientId: 'mock-client', clientSecret: 'wrong-secret' }) })
  const error = await client.list('sessions').catch((caught) => caught)
  assert.equal(error.code, 'auth_rejected')
  assert.doesNotMatch(`${error.message} ${JSON.stringify(error)}`, /wrong-secret|mock-secret/)
})

test('missing credentials fail before any request', async () => {
  const { mock, client } = make({ credentials: () => ({ clientId: '', clientSecret: '' }) })
  await assert.rejects(client.list('sessions'), (error) => error.code === 'no_credentials')
  assert.equal(mock.calls.length, 0)
})

test('a transport failure is retried and then reported without the cause', async () => {
  let attempts = 0
  const client = createEdFiClient({ baseUrl: 'https://sis.example.edu/api', credentials: creds, maxRetries: 1, sleep: async () => {}, fetchImpl: async () => { attempts += 1; throw new Error('ECONNRESET to 10.0.0.5 with secret') } })
  const error = await client.list('sessions').catch((caught) => caught)
  assert.equal(error.code, 'unreachable')
  assert.doesNotMatch(error.message, /10\.0\.0\.5|secret/)
  assert.equal(attempts, 2)
})

test('more rows than the cap is an error, never a silent truncation', async () => {
  const { client } = make({ pageSize: 2, maxRows: 3 })
  await assert.rejects(client.list('sessions'), (error) => error.code === 'row_limit')
})

test('a response that is not a list is rejected', async () => {
  const client = createEdFiClient({
    baseUrl: 'https://sis.example.edu/api', credentials: creds,
    fetchImpl: async (url) => (String(url).endsWith('/oauth/token')
      ? new Response(JSON.stringify({ access_token: 't', expires_in: 60 }), { status: 200 })
      : new Response(JSON.stringify({ message: 'oops' }), { status: 200 })),
  })
  await assert.rejects(client.list('sessions'), (error) => error.code === 'bad_payload')
})

test('change versions: the window, a server with change queries off, and deleted ids', async () => {
  const on = make({}, { newestChangeVersion: 42, oldestChangeVersion: 7, deleted: { students: [{ id: 'a', changeVersion: 10 }, { id: 'b', changeVersion: 30 }] } })
  assert.deepEqual(await on.client.availableChangeVersions(), { oldestChangeVersion: 7, newestChangeVersion: 42 })
  assert.deepEqual(await on.client.deletedIds('students', { minChangeVersion: 20 }), ['b'])
  assert.equal(await make({}, { changeVersions: null }).client.availableChangeVersions(), null)
})

test('credentials come from named environment variables, and the setup record says how to rotate', () => {
  assert.deepEqual(credentialsFromEnv({ EDFI_CLIENT_ID: 'id', EDFI_CLIENT_SECRET: 'secret' })(), { clientId: 'id', clientSecret: 'secret' })
  assert.deepEqual(credentialsFromEnv({})(), { clientId: '', clientSecret: '' })
  assert.deepEqual(Object.values(EDFI_SETUP.references).sort(), ['EDFI_BASE_URL', 'EDFI_CLIENT_ID', 'EDFI_CLIENT_SECRET'])
  assert.match(EDFI_SETUP.rotation, /new key/i)
})

test('the client works over real HTTP against a loopback server', async () => {
  const mock = createEdFiMock({ data: { sessions: rows(3), students: [] } })
  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const headers = new Headers()
    for (const [name, value] of Object.entries(request.headers)) headers.set(name, String(value))
    const result = mock.handle({ method: request.method, url: new URL(request.url, 'http://localhost'), headers, body: Buffer.concat(chunks).toString() })
    response.writeHead(result.status, result.headers)
    response.end(result.body)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const client = createEdFiClient({ baseUrl: `http://127.0.0.1:${server.address().port}`, credentials: creds, pageSize: 2 })
    assert.equal((await client.list('sessions')).length, 3)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
