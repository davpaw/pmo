import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createHarness, START } from './test-harness.js'
import { createSignIn } from './sign-in.js'
import { createTokenAuthenticator, issueToken } from './auth.js'
import { credentialHash } from './auth-context.js'
import { createPlatformStorage } from './file-storage.js'
import { createAtlasKeys } from './atlas-keys.js'
import { ATLAS_SESSION_PATH as route } from '../../../src/contracts/atlas-access.js'

const cookie = values => values.map(value => value.split(';')[0]).join('; ')
const world = (t, overrides = {}) => {
  const clock = { time: Date.parse(START) }, now = () => new Date(clock.time).toISOString()
  const signIn = createSignIn({ issuer: 'https://idp.example', clientId: 'atlas', redirectUri: 'https://college.example/v1/platform/auth/callback', authorizationEndpoint: 'https://idp.example/authorize', tokenEndpoint: 'https://idp.example/token', authenticator: { inspect: () => ({ ok: false }) }, sessionSecret: randomBytes(32).toString('hex'), now })
  const admin = issueToken({ id: 'admin-1', roles: ['institution-admin'], issuedAt: START, expiresAt: new Date(clock.time + 60000).toISOString() })
  const student = issueToken({ id: 'student-1', roles: ['student'], issuedAt: START, expiresAt: null })
  const tokens = createTokenAuthenticator({ entries: [admin.entry, student.entry], now })
  const h = createHarness({ apiOptions: { signIn, now, authenticator: { authenticate: headers => tokens.authenticate(headers) || signIn.authenticate(headers) }, ...overrides } })
  t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  const call = (method, key, more = {}) => h.api.handle({ method, path: route, ip: 'atlas-test', headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...more }, body: {} })
  return { h, signIn, admin, student, clock, now, call }
}

test('only a presented admin key creates an Atlas session; cookies cannot mask a bad key', async t => {
  const w = world(t)
  const old = cookie(w.signIn.issueSession({ actor: { id: 'admin-1', kind: 'person', roles: ['institution-admin'] } }).cookies)
  assert.equal((await w.call('GET', null, { cookie: old })).status, 401)
  const bad = randomBytes(32).toString('base64url')
  assert.equal((await w.call('POST', bad, { cookie: old })).status, 401)
  assert.equal((await w.call('POST', w.student.token)).status, 403)
  const result = await w.call('POST', w.admin.token)
  assert.equal(result.status, 200)
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax']) assert.ok(result.headers['set-cookie'][0].includes(flag))
  const accepted = await w.call('GET', null, { cookie: cookie(result.headers['set-cookie']) })
  assert.equal(accepted.status, 200)
  assert.equal(accepted.body.authentication, 'atlas-key')
  const audit = JSON.stringify(w.h.api.audit.entries())
  assert.ok(!audit.includes(w.admin.token) && !audit.includes(bad))
  w.clock.time += 61000
  assert.equal((await w.call('GET', null, { cookie: cookie(result.headers['set-cookie']) })).status, 401)
})

test('registry key rotation invalidates the resulting session and stores no plaintext', async t => {
  const w = world(t), store = createPlatformStorage({ root: w.h.dir }).records
  const registry = createAtlasKeys({ storage: store, now: w.now })
  const install = () => { const value = issueToken({ id: 'admin-1', roles: ['institution-admin'], issuedAt: START, expiresAt: new Date(w.clock.time + 60000).toISOString() }); registry.install({ ...value.entry, credentialId: credentialHash('bearer', value.token) }); return value.token }
  const first = install(), result = await w.call('POST', first)
  assert.equal(result.status, 200)
  const second = install()
  assert.equal((await w.call('GET', null, { cookie: cookie(result.headers['set-cookie']) })).status, 401)
  assert.equal((await w.call('POST', first)).status, 401)
  assert.equal((await w.call('POST', second)).status, 200)
  assert.ok(!store.getItem('atlas-admin-keys-v1').includes(second))
})

test('current role removal and policy-integrity failures remain refusals', async t => {
  let allowed = true
  const w = world(t, { personRoles: actor => actor.id === 'admin-1' && !allowed ? [] : actor.roles })
  const good = await w.call('POST', w.admin.token)
  allowed = false
  assert.equal((await w.call('GET', null, { cookie: cookie(good.headers['set-cookie']) })).status, 403)
  assert.equal((await w.call('POST', w.admin.token)).status, 403)
  allowed = true
  const file = `${w.h.dir}/policy/institution-access-v1.json`, state = JSON.parse(fs.readFileSync(file))
  state.published[0].policy.title = 'Changed without publication'
  fs.writeFileSync(file, JSON.stringify(state))
  const failed = await w.call('POST', w.admin.token)
  assert.equal(failed.status, 503)
  assert.equal(failed.body.error.code, 'ACCESS_POLICY_CORRUPT')
  assert.equal(failed.headers?.['set-cookie'], undefined)
})


test('person revocation invalidates both the original key and exchanged cookie', async t => {
  const w = world(t)
  const result = await w.call('POST', w.admin.token)
  assert.equal(result.status, 200)
  const revoked = await w.h.api.handle({ method: 'POST', path: '/v1/platform/auth/revoke', headers: { authorization: `Bearer ${w.admin.token}` }, body: { personId: 'admin-1', reason: 'credential-rotation' }, ip: 'revoke-test' })
  assert.equal(revoked.status, 200)
  assert.equal((await w.call('GET', null, { cookie: cookie(result.headers['set-cookie']) })).status, 401)
  assert.equal((await w.call('POST', w.admin.token)).status, 401)
})

test('key attempts are rate limited and local registry credentials cannot authenticate in production', async t => {
  const w = world(t, { rateLimit: { failedAuthLimit: 2, windowMs: 60000 } })
  for (let i = 0; i < 2; i++) assert.equal((await w.call('POST', randomBytes(32).toString('base64url'))).status, 401)
  assert.equal((await w.call('POST', w.admin.token)).status, 429)
  const storage = createPlatformStorage({ root: w.h.dir }).records
  const registry = createAtlasKeys({ storage, now: w.now, env: { NODE_ENV: 'production', PLATFORM_HOST: '127.0.0.1' } })
  registry.install({ ...w.admin.entry, credentialId: credentialHash('bearer', w.admin.token), localDemo: true })
  assert.equal(registry.authenticate({ authorization: `Bearer ${w.admin.token}` }), null)
})
