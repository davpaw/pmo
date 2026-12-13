import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { ATLAS_SESSION_PATH, ATLAS_ADMIN_ROLE, atlasKeyHeader, atlasKeyEntryErrors } from '../../../src/contracts/atlas-access.js'
assert.equal(ATLAS_SESSION_PATH, '/v1/platform/atlas/session')
assert.equal(ATLAS_ADMIN_ROLE, 'institution-admin')
const key = randomBytes(32).toString('base64url')
assert.equal(atlasKeyHeader(key), `Bearer ${key}`)
assert.equal(atlasKeyHeader(key + '\r\n'), null)
const entry = { credentialId: randomBytes(32).toString('hex'), tokenHash: randomBytes(32).toString('hex'), actor: { id: 'validator-person', roles: [ATLAS_ADMIN_ROLE] }, issuedAt: '2026-01-01T00:00:00Z', expiresAt: '2026-01-01T01:00:00Z' }
assert.deepEqual(atlasKeyEntryErrors(entry), [])
for (const change of [{ token: key }, { expiresAt: null }, { actor: { ...entry.actor, secret: key } }, { tokenHash: key }]) assert.ok(atlasKeyEntryErrors({ ...entry, ...change }).length)
console.log('Atlas access contract is valid; credential metadata excludes secret values.')
