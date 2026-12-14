import test from 'node:test'
import assert from 'node:assert/strict'
import { atlasKeyHeader, ATLAS_ADMIN_ROLE, ATLAS_SESSION_PATH, atlasLocalKeyDays, ATLAS_LOCAL_KEY_DEFAULT_DAYS, ATLAS_LOCAL_KEY_MAX_DAYS } from './atlas-access.js'
test('Atlas credential metadata has a bounded header and the existing administrator audience', () => {
  assert.equal(ATLAS_ADMIN_ROLE, 'institution-admin')
  assert.equal(ATLAS_SESSION_PATH, '/v1/platform/atlas/session')
  for (const value of ['', 'short', 'a'.repeat(8193), 'a'.repeat(32) + '\r\nOther: yes']) assert.equal(atlasKeyHeader(value), null)
  assert.equal(atlasKeyHeader('a'.repeat(43)), 'Bearer ' + 'a'.repeat(43))
})

test('local Atlas credential validity is bounded independently of session limits', () => {
  assert.equal(ATLAS_LOCAL_KEY_DEFAULT_DAYS, 30)
  assert.equal(ATLAS_LOCAL_KEY_MAX_DAYS, 90)
  assert.equal(atlasLocalKeyDays(), 30)
  for (const days of [1, 7, 30, 90]) assert.equal(atlasLocalKeyDays(String(days)), days)
  for (const value of ['', 'forever', '1.5', '1e1', 0, -1, 91, null, NaN, Infinity]) assert.throws(() => atlasLocalKeyDays(value), /whole number from 1 through 90/)
})
