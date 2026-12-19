import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'
import { browserSignInRedirect, SIGN_IN_REDIRECT_KEY, SIGN_IN_REDIRECT_WINDOW_MS } from './sign-in-redirect.js'

const module = { id: 'test', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Records' }], state: () => { throw Error('Seed state must never be constructed') } }
const response = (body, status = 200) => ({ status, json: async () => body })
const SIGNED_OUT = () => response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401)
const SIGNED_IN = (path) => (path.endsWith('session') ? response({ actor: { id: 'person-a', roles: ['viewer'] } }) : response({ data: { found: true } }))

// A redirect with a recording navigate and an in-memory clock and tab storage.
const redirector = ({ recent = false } = {}) => {
  const calls = { navigate: [], mark: 0, clear: 0 }
  return { calls, navigate: (url) => calls.navigate.push(url), recentlyRedirected: () => recent, mark: () => { calls.mark += 1 }, clear: () => { calls.clear += 1 } }
}
const rig = (handler, signInRedirect) => createHost({ modules: [module], platform: { url: 'https://college.example', returnPath: '/records', fetchImpl: async (url, options) => handler(new URL(url).pathname, options), ...(signInRedirect ? { signInRedirect } : {}) } })
const NOTICE = /needs you to sign in again|Sign in with your college/

test('a page with nobody signed in goes straight to the login page, once, without the notice', async () => {
  const redirect = redirector()
  const store = rig(SIGNED_OUT, redirect)
  await store.ready
  assert.deepEqual(redirect.calls.navigate, ['https://college.example/v1/platform/auth/sign-in?returnTo=%2Frecords'])
  assert.equal(redirect.calls.mark, 1)
  assert.equal(store.getState().identity.status, 'signing-in')
  const markup = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(markup, NOTICE)
  assert.match(markup, /role="status">Taking you to sign in/)
})

test('signed out again right after an automatic redirect, the page shows the ordinary notice and does not redirect again', async () => {
  const redirect = redirector({ recent: true })
  const store = rig(SIGNED_OUT, redirect)
  await store.ready
  assert.equal(redirect.calls.navigate.length, 0)
  assert.equal(redirect.calls.mark, 0)
  assert.equal(store.getState().identity.status, 'session-expired')
  assert.match(renderAppHtml(store.getState(), store.meta), NOTICE)
})

test('a connection failure keeps the connection notice and does not redirect', async () => {
  const redirect = redirector()
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async () => { throw new Error('offline') }, signInRedirect: redirect } })
  await store.ready
  assert.equal(redirect.calls.navigate.length, 0)
  assert.notEqual(store.getState().identity.status, 'signing-in')
})

test('a session that ends while a person is working keeps the notice and what they were writing', async () => {
  const redirect = redirector()
  let signedIn = true
  const store = rig((path) => (signedIn ? SIGNED_IN(path) : SIGNED_OUT()), redirect)
  await store.ready
  assert.equal(store.getState().actor.id, 'person-a')
  assert.equal(redirect.calls.clear, 1, 'a successful sign-in clears the once-only mark')
  signedIn = false
  await store.refresh()
  assert.equal(redirect.calls.navigate.length, 0, 'no redirect once someone has been signed in on this page')
  assert.equal(store.getState().identity.status, 'session-expired')
  assert.match(renderAppHtml(store.getState(), store.meta), NOTICE)
})

test('a host that does not ask for the redirect behaves as before', async () => {
  const store = rig(SIGNED_OUT)
  await store.ready
  assert.equal(store.getState().identity.status, 'session-expired')
  assert.match(renderAppHtml(store.getState(), store.meta), NOTICE)
})

const tabStorage = (initial = {}) => { const data = { ...initial }; return { getItem: (key) => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = String(value) }, removeItem: (key) => { delete data[key] }, data } }

test('the browser redirect remembers a redirect for this tab for a short time only', () => {
  let clock = 1_000_000
  const storage = tabStorage()
  const replaced = []
  const redirect = browserSignInRedirect({ location: { replace: (url) => replaced.push(url) }, storage, now: () => clock })
  assert.equal(redirect.recentlyRedirected(), false)
  redirect.mark()
  assert.equal(storage.data[SIGN_IN_REDIRECT_KEY], '1000000')
  assert.equal(redirect.recentlyRedirected(), true)
  clock += SIGN_IN_REDIRECT_WINDOW_MS - 1
  assert.equal(redirect.recentlyRedirected(), true)
  clock += 2
  assert.equal(redirect.recentlyRedirected(), false)
  redirect.mark(); redirect.clear()
  assert.equal(redirect.recentlyRedirected(), false)
  redirect.navigate('https://college.example/login')
  assert.deepEqual(replaced, ['https://college.example/login'])
})

test('where the tab cannot remember, the page never redirects blind', () => {
  const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
  const redirect = browserSignInRedirect({ location: { replace() {} }, storage: broken })
  assert.equal(redirect.recentlyRedirected(), true)
  assert.doesNotThrow(() => { redirect.mark(); redirect.clear() })
  assert.equal(browserSignInRedirect({ location: { replace() {} }, storage: undefined }).recentlyRedirected(), true)
})
