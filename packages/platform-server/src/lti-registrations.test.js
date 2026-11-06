import test from 'node:test'
import assert from 'node:assert/strict'
import { LtiRegistrationError, createLtiRegistrationStore, parseLtiRegistrationsFile } from './lti-registrations.js'

const memory = (initial = {}) => {
  const data = new Map(Object.entries(initial))
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v) }, data }
}
const REG = {
  issuer: 'https://canvas.example.edu', clientId: '10000000000001', deploymentIds: ['dep-1', 'dep-2'],
  authorizationEndpoint: 'https://canvas.example.edu/api/lti/authorize_redirect', tokenEndpoint: 'https://canvas.example.edu/login/oauth2/token',
  jwksUri: 'https://canvas.example.edu/api/lti/security/jwks', lmsProduct: 'canvas',
}
const STORED = (storage) => JSON.parse(storage.getItem('lti-registrations-v1'))

test('a registration is found by issuer, client id and deployment id, and persists in the records store', () => {
  const storage = memory()
  const store = createLtiRegistrationStore({ storage })
  store.add(REG)
  const hit = store.resolve({ issuer: REG.issuer, clientId: REG.clientId, deploymentId: 'dep-2' })
  assert.equal(hit.ok, true)
  assert.equal(hit.registration.lmsProduct, 'canvas')
  assert.equal(STORED(storage).length, 1)
  const reopened = createLtiRegistrationStore({ storage })
  assert.equal(reopened.resolve({ issuer: REG.issuer, clientId: REG.clientId, deploymentId: 'dep-1' }).ok, true)
})

test('another issuer, an unknown client or an unknown deployment is refused, and the answer names only the check', () => {
  const store = createLtiRegistrationStore({ storage: memory() })
  store.add(REG)
  assert.deepEqual(store.resolve({ issuer: 'https://canvas.example.edu.evil.example', clientId: REG.clientId, deploymentId: 'dep-1' }), { ok: false, reason: 'unknown_issuer' })
  assert.deepEqual(store.resolve({ issuer: 'https://canvas.example.edu/', clientId: REG.clientId, deploymentId: 'dep-1' }), { ok: false, reason: 'unknown_issuer' })
  assert.deepEqual(store.resolve({ issuer: REG.issuer, clientId: 'other', deploymentId: 'dep-1' }), { ok: false, reason: 'unknown_client' })
  assert.deepEqual(store.resolve({ issuer: REG.issuer, clientId: REG.clientId, deploymentId: 'dep-9' }), { ok: false, reason: 'unknown_deployment' })
  assert.deepEqual(store.resolve({}), { ok: false, reason: 'unknown_issuer' })
  assert.deepEqual(store.resolve({ issuer: REG.issuer, clientId: REG.clientId }), { ok: false, reason: 'unknown_deployment' })
})

test('a registration with an address that is not https, credentials in it, a secret value or no deployment is refused', () => {
  const store = createLtiRegistrationStore({ storage: memory() })
  for (const [bad, pattern] of [
    [{ issuer: 'http://canvas.example.edu' }, /issuer/],
    [{ authorizationEndpoint: 'http://canvas.example.edu/authorize' }, /authorizationEndpoint/],
    [{ tokenEndpoint: 'https://user:pw@canvas.example.edu/token' }, /tokenEndpoint/],
    [{ jwksUri: 'ftp://canvas.example.edu/keys' }, /jwksUri/],
    [{ deploymentIds: [] }, /deployment/],
    [{ lmsProduct: 'unknown-lms' }, /lmsProduct/],
    [{ clientSecret: 'a-raw-secret-value' }, /vault reference/],
    [{ privateKey: '-----BEGIN PRIVATE KEY-----' }, /vault reference/],
    [{ keyReference: 'not-a-reference' }, /vault reference/],
  ]) {
    assert.throws(() => store.add({ ...REG, ...bad }), (error) => error instanceof LtiRegistrationError && pattern.test(error.message) && !/a-raw-secret-value|BEGIN PRIVATE/.test(error.message), JSON.stringify(Object.keys(bad)))
  }
  assert.equal(store.count(), 0)
})

test('the same issuer and client id twice is refused; a registration can be removed', () => {
  const store = createLtiRegistrationStore({ storage: memory() })
  store.add(REG)
  assert.throws(() => store.add({ ...REG, deploymentIds: ['x'] }), { code: 'LTI_REGISTRATION_EXISTS' })
  store.remove(REG.issuer, REG.clientId)
  assert.equal(store.resolve({ issuer: REG.issuer, clientId: REG.clientId, deploymentId: 'dep-1' }).ok, false)
  assert.throws(() => store.remove(REG.issuer, REG.clientId), { code: 'LTI_REGISTRATION_UNKNOWN' })
})

test('sync adds and replaces, deletes nothing, and one bad entry changes nothing', () => {
  const storage = memory()
  const store = createLtiRegistrationStore({ storage })
  store.add(REG)
  const moodle = { ...REG, issuer: 'https://moodle.example.edu', clientId: 'm1', lmsProduct: 'moodle', authorizationEndpoint: 'https://moodle.example.edu/mod/lti/auth.php', tokenEndpoint: 'https://moodle.example.edu/mod/lti/token.php', jwksUri: 'https://moodle.example.edu/mod/lti/certs.php' }
  assert.equal(store.sync([moodle, { ...REG, deploymentIds: ['dep-1', 'dep-3'] }]), 2)
  assert.deepEqual(store.resolve({ issuer: REG.issuer, clientId: REG.clientId, deploymentId: 'dep-3' }).ok, true)
  assert.equal(store.resolve({ issuer: REG.issuer, clientId: REG.clientId, deploymentId: 'dep-2' }).ok, false)
  const before = storage.getItem('lti-registrations-v1')
  assert.throws(() => store.sync([{ ...moodle, clientId: 'm2' }, { ...REG, issuer: 'http://bad' }]))
  assert.equal(storage.getItem('lti-registrations-v1'), before)
  assert.equal(store.sync([]), 2)
})

test('a store that cannot be read stops startup instead of starting empty', () => {
  assert.throws(() => createLtiRegistrationStore({ storage: memory({ 'lti-registrations-v1': '{not json' }) }), { code: 'LTI_STORE_CORRUPT' })
  assert.throws(() => createLtiRegistrationStore({ storage: memory({ 'lti-registrations-v1': '{}' }) }), { code: 'LTI_STORE_CORRUPT' })
})

test('the registrations file may be a list or { registrations }, and a bad file says so without repeating it', () => {
  assert.equal(parseLtiRegistrationsFile(JSON.stringify([REG])).length, 1)
  assert.equal(parseLtiRegistrationsFile(JSON.stringify({ registrations: [REG] })).length, 1)
  assert.throws(() => parseLtiRegistrationsFile('secret-looking text'), (error) => error.code === 'LTI_FILE_INVALID' && !/secret-looking/.test(error.message))
  assert.throws(() => parseLtiRegistrationsFile('{"a":1}'), { code: 'LTI_FILE_INVALID' })
})

test('registration changes are audited by ids and counts only', () => {
  const events = []
  const store = createLtiRegistrationStore({ storage: memory(), audit: { append: ({ event }) => events.push(event) } })
  store.add(REG, { id: 'admin-1' })
  store.remove(REG.issuer, REG.clientId, { id: 'admin-1' })
  assert.deepEqual(events.map((event) => event.type), ['lti.registration.added', 'lti.registration.removed'])
  assert.equal(JSON.stringify(events).includes('canvas.example.edu/login'), false)
  assert.deepEqual(events[0].payload, { lmsProduct: 'canvas', deployments: 2 })
})
