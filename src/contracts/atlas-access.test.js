import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasKeyHeader, ATLAS_ADMIN_ROLE, ATLAS_SESSION_PATH } from './atlas-access.js'
test('Atlas credential metadata has a bounded header and the existing administrator audience', () => {
  assert.equal(ATLAS_ADMIN_ROLE, 'institution-admin')
  assert.equal(ATLAS_SESSION_PATH, '/v1/platform/atlas/session')
  for (const value of ['', 'short', 'a'.repeat(8193), 'a'.repeat(32) + '\r\nOther: yes']) assert.equal(atlasKeyHeader(value), null)
  assert.equal(atlasKeyHeader('a'.repeat(43)), 'Bearer ' + 'a'.repeat(43))
})
