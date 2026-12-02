import test from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_SEARCH_CONSENT, catalogRetrievalSettings, createCatalogRetrieval, minimizeCatalogSearch, queryAddress } from './catalog-retrieval.js'
import { createHarness } from './test-harness.js'

const TOKEN = 'query-secret-token-5555'
const SETTINGS = catalogRetrievalSettings({ HIGHERED_QUERY_SERVICE_URL: 'https://query.example/', HIGHERED_QUERY_ACCESS_TOKEN: TOKEN })
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const DOCUMENTS = [
  { id: 'cat-2026', title: 'Catalog 2026', status: 'active', domain_id: 'catalog', owner: 'registrar@example.edu' },
  { id: 'hr-1', title: 'Staff handbook', status: 'active', domain_id: 'hr' },
  { id: 'cat-old', title: 'Catalog 2019', status: 'archived', domain_id: 'catalog' },
]

/** A harness whose Query service is a function; `seen` collects what reached it. */
const setup = (handler = (path) => (path === '/documents' ? json(DOCUMENTS) : json({ results: [{ id: 'p1', text: 'BIOL 0150 requires CHEM 0110.' }] })), settings = SETTINGS) => {
  const seen = []
  const catalogRetrieval = createCatalogRetrieval({
    settings,
    fetchImpl: async (url, init) => { seen.push({ url, init, body: init.body ? JSON.parse(init.body) : null }); return handler(new URL(url).pathname, init) },
  })
  return { h: createHarness({ apiOptions: { catalogRetrieval } }), seen }
}
const grant = (h, who, scopes) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes } })
const search = (h, who, body) => h.call(who, 'POST', '/v1/platform/catalog-knowledge/search', { body })

test('only https Query addresses leave the machine; http is accepted for localhost only', () => {
  assert.deepEqual(queryAddress('https://query.example/ai/complete'), { ok: true, baseUrl: 'https://query.example' })
  assert.equal(queryAddress('http://127.0.0.1:8000').ok, true)
  assert.equal(queryAddress('http://query.example').reason, 'insecure_address')
  assert.equal(queryAddress('https://user:pw@query.example').reason, 'invalid_address')
  assert.equal(queryAddress('').reason, 'not_configured')
  assert.equal(createCatalogRetrieval({ settings: catalogRetrievalSettings({ HIGHERED_QUERY_SERVICE_URL: 'https://query.example' }) }).status().reason, 'token_missing')
})

test('the search allowlist keeps the question, document ids and a bounded limit, and names what it drops', () => {
  const { request, withheld } = minimizeCatalogSearch({ query: ' prerequisites for BIOL 0150 ', documentIds: ['cat-2026', 'cat-2026'], limit: 99, studentId: 's-1', context: { gpa: 3.2 } })
  assert.deepEqual(request, { query: 'prerequisites for BIOL 0150', domainId: 'catalog', documentIds: ['cat-2026'], limit: 10 })
  assert.deepEqual(withheld, ['context', 'studentId'])
  assert.equal(minimizeCatalogSearch({ query: '' }).problem, 'QUERY_REQUIRED')
  assert.equal(minimizeCatalogSearch({ query: 'x'.repeat(501) }).problem, 'QUERY_TOO_LONG')
  assert.equal(minimizeCatalogSearch({ query: 'q', documentIds: ['../etc'] }).problem, 'DOCUMENT_IDS_INVALID')
})

test('discovery holds the token on the server and returns only active catalog documents, trimmed', async () => {
  const { h, seen } = setup()
  const done = await h.call('student-1', 'GET', '/v1/platform/catalog-knowledge/documents')
  assert.equal(done.status, 200)
  assert.deepEqual(done.body.documents, [{ id: 'cat-2026', title: 'Catalog 2026', status: 'active', domain_id: 'catalog' }])
  assert.equal(seen[0].url, 'https://query.example/documents?limit=100&offset=0')
  assert.equal(seen[0].init.headers.authorization, `Bearer ${TOKEN}`)
  assert.doesNotMatch(JSON.stringify(done.body), new RegExp(TOKEN))
})

test('a search without guidance consent is refused, audited without the question, and nothing is sent', async () => {
  const { h, seen } = setup()
  const done = await search(h, 'student-1', { query: 'Can I take BIOL 0150 with my 2.1 GPA?' })
  assert.equal(done.status, 403)
  assert.equal(done.body.error.code, 'CONSENT_REQUIRED')
  assert.equal(seen.length, 0)
  const logged = h.api.audit.query({ type: 'platform.catalog_retrieval_refused' })
  assert.equal(logged.length, 1)
  assert.equal(logged[0].event.payload.reason, 'consent_required')
  assert.doesNotMatch(JSON.stringify(logged), /BIOL 0150|GPA/)
})

test('with consent the masked question and allowlisted fields reach Query; the audit records the outcome, not the text', async () => {
  const { h, seen } = setup()
  assert.equal((await grant(h, 'student-1', [CATALOG_SEARCH_CONSENT])).status, 200)
  const done = await search(h, 'student-1', { query: 'Email jo@example.edu about BIOL 0150', documentIds: ['cat-2026'], limit: 3, studentRecord: { id: 's-1' } })
  assert.equal(done.status, 200)
  assert.deepEqual(done.body.results, [{ id: 'p1', text: 'BIOL 0150 requires CHEM 0110.' }])
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, 'https://query.example/ai/rag-search')
  assert.deepEqual(seen[0].body, { query: 'Email [email] about BIOL 0150', domainId: 'catalog', documentIds: ['cat-2026'], limit: 3 })
  assert.equal(seen[0].init.headers.authorization, `Bearer ${TOKEN}`)
  const [entry] = h.api.audit.query({ type: 'platform.catalog_retrieval_completed' })
  assert.equal(entry.event.payload.outcome, 'answered')
  assert.equal(entry.event.payload.masked, true)
  assert.deepEqual(entry.event.payload.withheld, ['studentRecord'])
  assert.doesNotMatch(JSON.stringify(entry), /BIOL|jo@example/)
})

test('an invalid search is refused before consent or egress, and audited by reason only', async () => {
  const { h, seen } = setup()
  const done = await search(h, 'student-1', { query: '   ', note: 'private' })
  assert.equal(done.status, 400)
  assert.equal(seen.length, 0)
  const [entry] = h.api.audit.query({ type: 'platform.catalog_retrieval_refused' })
  assert.deepEqual(entry.event.payload, { reason: 'QUERY_REQUIRED', withheld: ['note'] })
})

test('without a Query address and token the routes answer 501 and nothing leaves', async () => {
  const { h, seen } = setup(undefined, catalogRetrievalSettings({}))
  assert.equal((await grant(h, 'student-1', [CATALOG_SEARCH_CONSENT])).status, 200)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/catalog-knowledge/documents')).status, 501)
  const done = await search(h, 'student-1', { query: 'BIOL 0150' })
  assert.equal(done.status, 501)
  assert.equal(done.body.error.code, 'CATALOG_RETRIEVAL_NOT_CONFIGURED')
  assert.equal(seen.length, 0)
})

test('a Query failure or timeout becomes a safe error with no token or upstream detail', async () => {
  const { h } = setup(() => json({ detail: `bad token ${TOKEN}` }, 401))
  assert.equal((await grant(h, 'student-1', [CATALOG_SEARCH_CONSENT])).status, 200)
  const done = await search(h, 'student-1', { query: 'BIOL 0150' })
  assert.equal(done.status, 502)
  assert.doesNotMatch(JSON.stringify(done.body), new RegExp(TOKEN))
  const slow = createCatalogRetrieval({ settings: SETTINGS, timeoutMs: 10, fetchImpl: (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) })
  assert.deepEqual(await slow.search({ query: 'q', domainId: 'catalog', documentIds: null, limit: 4 }), { ok: false, code: 'UPSTREAM_TIMEOUT' })
})

test('a signed-out caller cannot reach either route', async () => {
  const { h, seen } = setup()
  assert.equal((await h.call(null, 'GET', '/v1/platform/catalog-knowledge/documents')).status, 401)
  assert.equal((await search(h, null, { query: 'BIOL 0150' })).status, 401)
  assert.equal(seen.length, 0)
})
