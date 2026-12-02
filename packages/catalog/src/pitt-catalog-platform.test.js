import test from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_DOCUMENTS_PATH, CATALOG_SEARCH_PATH, platformConnection } from './pitt-catalog-prototype.js'

test('cited retrieval reaches the platform with the person\'s session and reads no Query address or token', () => {
  const connection = platformConnection({ VITE_PLATFORM_API_URL: 'https://platform.example/', VITE_CATALOG_RETRIEVAL_ENABLED: 'true', VITE_QUERY_SERVICE_URL: 'https://query.example' }, { getToken: () => 'session-1' })
  assert.equal(connection.baseUrl, 'https://platform.example')
  assert.equal(connection.configured, true)
  assert.equal(connection.getToken(), 'session-1')
  assert.equal(platformConnection({ VITE_PLATFORM_API_URL: 'https://platform.example' }, {}).configured, false)
  assert.equal(platformConnection({ VITE_QUERY_SERVICE_URL: 'https://query.example', VITE_CATALOG_RETRIEVAL_ENABLED: 'true' }, {}).configured, false)
  assert.equal(CATALOG_DOCUMENTS_PATH, '/v1/platform/catalog-knowledge/documents')
  assert.equal(CATALOG_SEARCH_PATH, '/v1/platform/catalog-knowledge/search')
})
