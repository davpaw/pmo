import test from 'node:test'
import assert from 'node:assert/strict'

import {
  discoverCatalogKnowledge,
  getQueryCatalogRuntimeConfig,
  normalizeQueryServiceUrl,
  searchCatalogKnowledge,
} from './query-catalog-service.js'

test('Query catalog config accepts either a service host or an AIRouter completion URL', () => {
  assert.equal(normalizeQueryServiceUrl('https://query.example/ai/complete'), 'https://query.example')
  assert.deepEqual(getQueryCatalogRuntimeConfig({ VITE_QUERY_SERVICE_URL: 'https://query.example/' }), {
    apiBaseUrl: 'https://query.example', accessToken: '', configured: true, mode: 'live',
  })
  assert.equal(getQueryCatalogRuntimeConfig({ VITE_AIROUTER_API_BASE_URL: 'https://router.example' }).configured, false)
})

test('catalog retrieval uses the Query RAG contract and keeps its scope in catalog', async () => {
  let request
  const results = await searchCatalogKnowledge('Which CS courses cover algorithms?', {
    config: { apiBaseUrl: 'https://query.example', accessToken: 'test-token', configured: true },
    fetcher: async (url, init) => {
      request = { url, init }
      return { ok: true, json: async () => ({ results: [{ docId: 'pitt-cs', text: 'Algorithms.' }] }) }
    },
  })
  assert.equal(request.url, 'https://query.example/ai/rag-search')
  assert.equal(request.init.headers.authorization, 'Bearer test-token')
  assert.deepEqual(JSON.parse(request.init.body), {
    query: 'Which CS courses cover algorithms?', domainId: 'catalog', documentIds: null, limit: 4,
  })
  assert.equal(results[0].docId, 'pitt-cs')
})

test('document discovery returns active catalog-domain documents only', async () => {
  const documents = await discoverCatalogKnowledge({
    config: { apiBaseUrl: 'https://query.example', accessToken: '', configured: true },
    fetcher: async () => ({ ok: true, json: async () => ([
      { id: 'catalog', status: 'active', domain_id: 'catalog' },
      { id: 'manual', status: 'active', domain_id: 'facilities' },
      { id: 'old', status: 'superseded', domain_id: 'catalog' },
    ]) }),
  })
  assert.deepEqual(documents.map((document) => document.id), ['catalog'])
})
