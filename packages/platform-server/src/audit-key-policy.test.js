import test from 'node:test'
import assert from 'node:assert/strict'
import { auditKeyPolicy } from './audit-key-policy.js'
import { devTokenPolicy, isLocalMode } from './dev-tokens.js'

const KEY = 'k'.repeat(40)

test('in local mode a missing audit key only warns', () => {
  for (const env of [{}, { NODE_ENV: 'development' }, { PLATFORM_AUDIT_HMAC_KEY: '' }, { PLATFORM_AUDIT_HMAC_KEY: '   ' }]) {
    const policy = auditKeyPolicy({ env, host: '127.0.0.1' })
    assert.equal(policy.local, true)
    assert.deepEqual(policy.problems, [])
    assert.match(policy.warning, /hash-chained but not signed/)
  }
  for (const host of ['localhost', '::1', '[::1]', 'LOCALHOST']) assert.deepEqual(auditKeyPolicy({ env: {}, host }).problems, [], host)
})

test('outside local mode a missing, empty or blank audit key stops the start', () => {
  const cases = [
    { env: { NODE_ENV: 'production' }, host: '127.0.0.1' },
    { env: { NODE_ENV: 'production', PLATFORM_AUDIT_HMAC_KEY: '' }, host: '127.0.0.1' },
    { env: { NODE_ENV: 'production', PLATFORM_AUDIT_HMAC_KEY: '  \n' }, host: '127.0.0.1' },
    { env: {}, host: '0.0.0.0' },
    { env: {}, host: 'platform.example.edu' },
    { env: { NODE_ENV: 'production' }, host: 'platform.example.edu' },
  ]
  for (const options of cases) {
    const policy = auditKeyPolicy(options)
    assert.equal(policy.local, false, JSON.stringify(options))
    assert.equal(policy.problems.length, 1, JSON.stringify(options))
    assert.match(policy.problems[0], /PLATFORM_AUDIT_HMAC_KEY is required/)
    assert.equal(policy.warning, null)
  }
})

test('with a key set the start is not stopped in either mode, and the message never carries a value', () => {
  for (const options of [{ env: { PLATFORM_AUDIT_HMAC_KEY: KEY }, host: '127.0.0.1' }, { env: { NODE_ENV: 'production', PLATFORM_AUDIT_HMAC_KEY: KEY }, host: '0.0.0.0' }]) {
    const policy = auditKeyPolicy(options)
    assert.deepEqual(policy.problems, [])
    assert.equal(policy.warning, null)
    assert.equal(policy.set, true)
  }
  const refused = auditKeyPolicy({ env: { NODE_ENV: 'production' }, host: '0.0.0.0' })
  assert.doesNotMatch(JSON.stringify(refused), new RegExp(KEY))
})

test('the audit key and the development tokens agree on what local mode is', () => {
  for (const env of [{}, { NODE_ENV: 'development' }, { NODE_ENV: 'production' }]) {
    for (const host of ['127.0.0.1', 'localhost', '::1', '0.0.0.0', 'platform.example.edu', '']) {
      const expected = isLocalMode({ env, host })
      assert.equal(auditKeyPolicy({ env, host }).local, expected, `${env.NODE_ENV} ${host}`)
      assert.equal(devTokenPolicy({ env, host }).local, expected, `${env.NODE_ENV} ${host}`)
    }
  }
})
