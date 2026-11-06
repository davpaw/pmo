import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { LtiKeyError, createLtiToolKeys, ltiToolKeySettingsFromEnvironment } from './lti-keys.js'
import { createHarness } from './test-harness.js'

const memory = (initial = {}) => {
  const data = new Map(Object.entries(initial))
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v) }, data }
}
const pem = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' })
const clock = (start = '2026-11-06T12:00:00.000Z') => { const c = { time: Date.parse(start) }; c.now = () => new Date(c.time).toISOString(); return c }
const verifies = (token, jwks) => {
  const [head, body, sig] = token.split('.')
  const { kid } = JSON.parse(Buffer.from(head, 'base64url').toString())
  const jwk = jwks.keys.find((item) => item.kid === kid)
  if (!jwk) return false
  return verify('sha256', Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'))
}

test('the published key set carries the key id and public parameters only', () => {
  const storage = memory()
  const keys = createLtiToolKeys({ storage, privateKeyPem: pem(), keyId: 'tool-2026-11' })
  const set = keys.jwks()
  assert.equal(set.keys.length, 1)
  assert.deepEqual(Object.keys(set.keys[0]).sort(), ['alg', 'e', 'kid', 'kty', 'n', 'use'])
  assert.equal(set.keys[0].kid, 'tool-2026-11')
  assert.equal(JSON.stringify([set, keys.status(), [...storage.data.values()]]).includes('PRIVATE'), false)
  assert.equal(JSON.stringify([...storage.data.values()]).includes('"d"'), false)
})

test('a token signed by the tool verifies against the published key set', () => {
  const keys = createLtiToolKeys({ storage: memory(), privateKeyPem: pem(), keyId: 'k1' })
  const token = keys.signJwt({ iss: 'tool', aud: 'lms', sub: 'x' })
  assert.equal(verifies(token, keys.jwks()), true)
  assert.equal(JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString()).alg, 'RS256')
})

test('rotation adds the new key before retiring the old one: both verify during the overlap, only the new after it', () => {
  const storage = memory()
  const time = clock()
  const first = createLtiToolKeys({ storage, privateKeyPem: pem(), keyId: 'k-old', now: time.now, overlapSeconds: 3600 })
  const oldToken = first.signJwt({ n: 1 })
  time.time += 60_000
  const second = createLtiToolKeys({ storage, privateKeyPem: pem(), keyId: 'k-new', now: time.now, overlapSeconds: 3600 })
  const newToken = second.signJwt({ n: 2 })
  const during = second.jwks()
  assert.deepEqual(during.keys.map((item) => item.kid), ['k-new', 'k-old'])
  assert.equal(verifies(oldToken, during), true)
  assert.equal(verifies(newToken, during), true)
  assert.deepEqual(second.status().retiring.map((item) => item.kid), ['k-old'])
  time.time += 3600_000
  assert.deepEqual(second.jwks().keys.map((item) => item.kid), ['k-new'])
  assert.equal(verifies(oldToken, second.jwks()), false)
  assert.equal(verifies(newToken, second.jwks()), true)
  const third = createLtiToolKeys({ storage, privateKeyPem: pem(), keyId: 'k-third', now: time.now, overlapSeconds: 3600 })
  assert.deepEqual(third.jwks().keys.map((item) => item.kid), ['k-third', 'k-new'])
  assert.equal(JSON.parse(storage.getItem('lti-tool-keys-v1')).some((item) => item.jwk.kid === 'k-old'), false)
})

test('restarting with the same key keeps the set; the same key id with another key is refused', () => {
  const storage = memory()
  const key = pem()
  createLtiToolKeys({ storage, privateKeyPem: key, keyId: 'k1' })
  assert.equal(createLtiToolKeys({ storage, privateKeyPem: key, keyId: 'k1' }).jwks().keys.length, 1)
  assert.throws(() => createLtiToolKeys({ storage, privateKeyPem: pem(), keyId: 'k1' }), { code: 'LTI_KEY_ID_REUSED' })
})

test('a weak, non-RSA or unreadable key is refused and the message never carries the key', () => {
  const weak = generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey.export({ type: 'pkcs8', format: 'pem' })
  const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' })
  for (const bad of [weak, ec, 'not a key', '']) {
    assert.throws(() => createLtiToolKeys({ storage: memory(), privateKeyPem: bad, keyId: 'k1' }), (error) => error instanceof LtiKeyError && !error.message.includes('BEGIN') && !error.message.includes('not a key'))
  }
  assert.throws(() => createLtiToolKeys({ storage: memory(), privateKeyPem: pem(), keyId: 'bad id!' }), { code: 'LTI_KEY_INVALID' })
})

test('a key store that cannot be read stops startup', () => {
  assert.throws(() => createLtiToolKeys({ storage: memory({ 'lti-tool-keys-v1': 'nope' }), privateKeyPem: pem(), keyId: 'k1' }), { code: 'LTI_KEY_STORE_CORRUPT' })
})

test('a key in the environment needs its id too; neither set means LTI is off', () => {
  assert.equal(ltiToolKeySettingsFromEnvironment({}), null)
  assert.throws(() => ltiToolKeySettingsFromEnvironment({ PLATFORM_LTI_TOOL_PRIVATE_KEY: 'x' }), /half set up/)
  assert.throws(() => ltiToolKeySettingsFromEnvironment({ PLATFORM_LTI_TOOL_KEY_ID: 'k1' }), /half set up/)
  assert.deepEqual(ltiToolKeySettingsFromEnvironment({ PLATFORM_LTI_TOOL_PRIVATE_KEY: ' pem ', PLATFORM_LTI_TOOL_KEY_ID: 'k1' }), { privateKeyPem: 'pem', keyId: 'k1' })
})

test('through the API: the key set is public at a stable address, the registrations list is for administrators, and neither shows a private key', async () => {
  const registration = {
    issuer: 'https://lms.example.edu', clientId: 'c1', deploymentIds: ['d1'], lmsProduct: 'moodle',
    authorizationEndpoint: 'https://lms.example.edu/auth', tokenEndpoint: 'https://lms.example.edu/token', jwksUri: 'https://lms.example.edu/keys',
  }
  const h = createHarness({ apiOptions: { ltiToolKey: { privateKeyPem: pem(), keyId: 'tool-1' }, ltiRegistrationSeed: [registration] } })
  const jwks = await h.api.handle({ method: 'GET', path: '/v1/platform/lti/jwks', headers: {}, body: null, ip: 'x' })
  assert.equal(jwks.status, 200)
  assert.equal(jwks.body.keys[0].kid, 'tool-1')
  assert.equal(JSON.stringify(jwks.body).includes('"d"'), false)
  assert.equal((await h.call(null, 'GET', '/v1/platform/lti/registrations')).status, 401)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/lti/registrations')).status, 403)
  const list = await h.call('admin-1', 'GET', '/v1/platform/lti/registrations')
  assert.equal(list.status, 200)
  assert.equal(list.body.registrations[0].issuer, 'https://lms.example.edu')
  assert.equal(list.body.toolKey.activeKeyId, 'tool-1')
  assert.equal(JSON.stringify(list.body).includes('PRIVATE'), false)
  h.restart()
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/lti/registrations')).body.registrations.length, 1)
})

test('with no tool key there is no key-set route, and the registrations list is empty', async () => {
  const h = createHarness()
  assert.equal((await h.api.handle({ method: 'GET', path: '/v1/platform/lti/jwks', headers: {}, body: null, ip: 'x' })).status, 404)
  const list = await h.call('admin-1', 'GET', '/v1/platform/lti/registrations')
  assert.deepEqual(list.body, { registrations: [], toolKey: null })
})
