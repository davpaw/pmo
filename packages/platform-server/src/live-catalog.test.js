import test from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_PUBLISHED_ENTITIES, createCatalogReadHandlersFromPublished } from '../../catalog/src/index.js'
import { liveReadHandlers } from './live-handlers.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const harness = () => {
  let h
  const live = liveReadHandlers({ getImports: () => h?.api.imports, entities: CATALOG_PUBLISHED_ENTITIES, build: createCatalogReadHandlersFromPublished })
  h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES], apiOptions: { readHandlers: live } })
  return h
}
const load = async (h, entity, rows) => {
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
}

test('a published course shows up in search on the next read, and a later one is added without a restart', async () => {
  const h = harness()
  assert.ok((await h.call('student-1', 'GET', '/v1/catalog/course-search', { query: { q: 'introduction' } })).body.data.total > 0)
  await load(h, 'courses', [{ course_code: 'ART 100', title: 'Studio Art', credits: '3', subject: 'ART' }])
  const first = await h.call('student-1', 'GET', '/v1/catalog/course-search', { query: { q: 'art100' } })
  assert.deepEqual(first.body.data.rows.map((item) => item.id), ['ART100'])
  assert.equal((await h.call('student-1', 'GET', '/v1/catalog/course-search', { query: { q: 'introduction' } })).body.data.total, 0)
  await load(h, 'courses', [{ course_code: 'ART 200', title: 'Drawing', credits: '3', subject: 'ART' }])
  assert.equal((await h.call('student-1', 'GET', '/v1/catalog/course-search', { query: { q: 'art' } })).body.data.total, 2)
})
