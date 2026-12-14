import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createHost, definePart, html, renderAppHtml } from './index.js'
import { ATLAS_SESSION_PATH } from '../../../src/contracts/atlas-access.js'
const view = { id: 'atlas', label: 'Atlas', keyChallenge: true, audience: ['institution-admin'], part: definePart({ id: 'atlas-test-part' }), view: () => html`<h1>Protected Atlas matrix</h1>` }

test('a first request immediately challenges, accepts only server proof and never stores the entered key', async () => {
  const key = randomBytes(32).toString('base64url')
  let authenticated = false, offline = false
  const urls = []
  const store = createHost({ modules: [], hostViews: [view], platform: { url: 'https://college.example', fetchImpl: async (url, options) => {
    urls.push(url)
    if (offline) throw Error('offline')
    if (options.method === 'POST') { const ok = options.headers.authorization === `Bearer ${key}`; if (ok) authenticated = true; return { status: ok ? 200 : 401, json: async () => ({ authenticated: ok }) } }
    return { status: authenticated ? 200 : 401, json: async () => authenticated ? { actor: { id: 'admin', roles: ['institution-admin'] }, authentication: 'atlas-key' } : { error: { code: 'ATLAS_KEY_REQUIRED' } } }
  } } })
  let output = renderAppHtml(store.getState(), store.meta)
  assert.match(output, /type="password"/)
  assert.doesNotMatch(output, /Your account needs|connection changed|Protected Atlas matrix/)
  await store.ready
  assert.equal(store.getState().atlasChallenge.status, 'idle')
  const wrong = randomBytes(32).toString('base64url')
  assert.equal((await store.signInAtlasKey(wrong)).ok, false)
  assert.equal(store.getState().atlasChallenge.error, 'invalid')
  assert.ok(!JSON.stringify(store.getState()).includes(wrong))
  assert.equal((await store.signInAtlasKey(key)).ok, true)
  assert.match(renderAppHtml(store.getState(), store.meta), /Protected Atlas matrix/)
  assert.ok(!JSON.stringify(store.getState()).includes(key))
  assert.ok(urls.every(url => new URL(url).pathname === ATLAS_SESSION_PATH && !url.includes(key)))
  authenticated = false
  await store.verifyAtlasSession()
  assert.equal(store.getState().atlasChallenge.error, 'expired')
  assert.equal(store.getState().atlasChallenge.open, true)
  store.cancelAtlasKey()
  assert.equal(store.getState().atlasChallenge.open, false)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Protected Atlas matrix/)
  await store.requestAtlasKey()
  assert.equal(store.getState().atlasChallenge.open, true)
  store.setConnection(false)
  assert.equal(store.getState().atlasChallenge.error, 'unavailable')
  await store.refresh()
  assert.equal(store.getState().atlasChallenge.status, 'idle')
  store.setConnection(true)
  offline = true
  await store.refresh()
  assert.equal(store.getState().atlasChallenge.error, 'unavailable')
})

test('a passwordless local host cannot open a key-protected view without the platform', () => {
  const store = createHost({ hostViews: [view] })
  assert.equal(store.getState().hostView, null)
  assert.equal(store.getState().atlasChallenge.open, true)
  assert.equal(store.openHostView('atlas').code, 'PLATFORM_REQUIRED')
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Protected Atlas matrix/)
})

test('requesting suite Atlas challenges immediately while an unrelated request is pending', async () => {
  let release
  const module = { id: 'viewer', role: { id: 'viewer', label: 'Viewer', landing: 'home' }, routes: [{ id: 'home', label: 'Home' }], platform: { roles: ['institution-admin'], routes: { home: [] } } }
  const store = createHost({ modules: [module], hostViews: [view], platform: { url: 'https://college.example', fetchImpl: async url => {
    const path = new URL(url).pathname
    if (path === '/v1/platform/ai/route') return new Promise(resolve => { release = () => resolve({ status: 200, json: async () => ({}) }) })
    return path === ATLAS_SESSION_PATH ? { status: 401, json: async () => ({ error: { code: 'ATLAS_KEY_REQUIRED' } }) } : { status: 200, json: async () => ({ actor: { id: 'admin', roles: ['institution-admin'] } }) }
  } } })
  await store.ready
  const pending = store.ask('Read a record')
  assert.equal(store.getState().busy, true)
  await store.openHostView('atlas')
  assert.equal(store.getState().atlasChallenge.status, 'idle')
  assert.match(renderAppHtml(store.getState(), store.meta), /type="password"/)
  release()
  await pending
  assert.equal(store.getState().hostView, null)
  assert.equal(store.getState().answer, null)
})


test('an accepted key whose session is not retained produces a visible error rather than an empty challenge', async () => {
  const key = randomBytes(32).toString('base64url')
  const store = createHost({ hostViews: [view], platform: { url: 'https://college.example', fetchImpl: async (_url, options) => ({ status: options.method === 'POST' ? 200 : 401, json: async () => options.method === 'POST' ? { authenticated: true } : { error: { code: 'ATLAS_KEY_REQUIRED' } } }) } })
  await store.ready
  assert.equal(store.getState().atlasChallenge.error, null)
  assert.equal((await store.signInAtlasKey(key)).ok, false)
  assert.equal(store.getState().atlasChallenge.error, 'session')
  assert.match(renderAppHtml(store.getState(), store.meta), /role="alert"/)
  assert.match(renderAppHtml(store.getState(), store.meta), /key was accepted/)
  assert.ok(!JSON.stringify(store.getState()).includes(key))
})

test('rechecking an unauthenticated session keeps the rejected-key error visible until a new attempt', async () => {
  const store = createHost({ hostViews: [view], platform: { url: 'https://college.example', fetchImpl: async () => ({ status: 401, json: async () => ({ error: { code: 'ATLAS_KEY_REQUIRED' } }) }) } })
  await store.ready
  await store.signInAtlasKey(randomBytes(32).toString('base64url'))
  await store.refresh()
  assert.equal(store.getState().atlasChallenge.error, 'invalid')
  const page = renderAppHtml(store.getState(), store.meta)
  assert.match(page, /expired or revoked/)
  assert.match(page, /id="atlas-auth-error" role="alert" tabindex="-1"/)
  assert.doesNotMatch(page, /Protected Atlas matrix/)
})

test('an unconfigured browser origin explains the address setup instead of blaming the key', async () => {
  const store = createHost({ hostViews: [view], platform: { url: 'https://college.example', fetchImpl: async (_url, options) => ({ status: options.method === 'POST' ? 403 : 401, json: async () => ({ error: { code: options.method === 'POST' ? 'ORIGIN_NOT_ALLOWED' : 'ATLAS_KEY_REQUIRED' } }) }) } })
  await store.ready
  await store.signInAtlasKey(randomBytes(32).toString('base64url'))
  await store.refresh()
  assert.equal(store.getState().atlasChallenge.error, 'origin')
  assert.match(renderAppHtml(store.getState(), store.meta), /configured secure Atlas address/)
})
