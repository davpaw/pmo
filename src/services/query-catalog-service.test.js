import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  CATALOG_DOCUMENTS_PATH,
  CATALOG_SEARCH_PATH,
  discoverCatalogKnowledge,
  getQueryCatalogRuntimeConfig,
  searchCatalogKnowledge,
} from './query-catalog-service.js'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const live = { apiBaseUrl: 'https://platform.example', configured: true, getToken: () => 'session-123' }
const reply = (body, ok = true, status = 200) => ({ ok, status, json: async () => body })

test('live retrieval needs the platform address and the explicit flag; no Query address or token is read', () => {
  const config = getQueryCatalogRuntimeConfig({ VITE_PLATFORM_API_URL: 'https://platform.example/', VITE_CATALOG_RETRIEVAL_ENABLED: 'true' }, {})
  assert.equal(config.apiBaseUrl, 'https://platform.example')
  assert.equal(config.configured, true)
  assert.equal(config.mode, 'live')
  assert.equal('accessToken' in config, false)
  assert.equal(getQueryCatalogRuntimeConfig({ VITE_PLATFORM_API_URL: 'https://platform.example' }, {}).configured, false)
  assert.equal(getQueryCatalogRuntimeConfig({ VITE_QUERY_SERVICE_URL: 'https://query.example', VITE_CATALOG_RETRIEVAL_ENABLED: 'true' }, {}).configured, false)
  assert.equal(getQueryCatalogRuntimeConfig({ VITE_CATALOG_RETRIEVAL_ENABLED: 'true' }, { baseUrl: 'https://hook.example', getToken: () => 'x' }).apiBaseUrl, 'https://hook.example')
})

test('search posts the question to the platform route with the person\'s session only', async () => {
  let request
  const results = await searchCatalogKnowledge('Which CS courses cover algorithms?', {
    config: live,
    documentIds: ['pitt-cs'],
    fetcher: async (url, init) => { request = { url, init }; return reply({ results: [{ docId: 'pitt-cs', text: 'Algorithms.' }] }) },
  })
  assert.equal(request.url, `https://platform.example${CATALOG_SEARCH_PATH}`)
  assert.equal(request.init.headers.authorization, 'Bearer session-123')
  assert.deepEqual(JSON.parse(request.init.body), { query: 'Which CS courses cover algorithms?', documentIds: ['pitt-cs'], limit: 4 })
  assert.equal(results[0].docId, 'pitt-cs')
})

test('discovery reads the platform document list, and a refusal surfaces the platform message', async () => {
  let url
  const documents = await discoverCatalogKnowledge({ config: live, fetcher: async (target) => { url = target; return reply({ documents: [{ id: 'catalog', status: 'active', domain_id: 'catalog' }] }) } })
  assert.equal(url, `https://platform.example${CATALOG_DOCUMENTS_PATH}`)
  assert.deepEqual(documents.map((document) => document.id), ['catalog'])
  await assert.rejects(
    searchCatalogKnowledge('BIOL 0150', { config: live, fetcher: async () => reply({ error: { code: 'CONSENT_REQUIRED', message: 'Turn on guidance in your AI settings to search the catalog with your question.' } }, false, 403) }),
    /Turn on guidance/,
  )
  assert.deepEqual(await discoverCatalogKnowledge({ config: { configured: false } }), [])
})

const SKIP = new Set(['node_modules', 'dist', '.git', 'data'])
const sources = (dir) => readdirSync(dir).flatMap((name) => {
  if (SKIP.has(name)) return []
  const path = join(dir, name)
  if (statSync(path).isDirectory()) return sources(path)
  return /\.(?:[cm]?js|jsx|ts|tsx|html|vue)$/.test(name) ? [path] : []
})

test('no browser Query token: the Vite Query access token variable is not read anywhere in src or packages', () => {
  const name = ['VITE', 'QUERY', 'ACCESS', 'TOKEN'].join('_')
  const offenders = [...sources(join(ROOT, 'src')), ...sources(join(ROOT, 'packages'))]
    .filter((path) => readFileSync(path, 'utf8').includes(name))
    .map((path) => relative(ROOT, path))
  assert.deepEqual(offenders, [])
})
