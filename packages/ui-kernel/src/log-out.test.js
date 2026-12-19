import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderApp, renderAppHtml } from './shell.js'
import { toHtml } from '@highered/shared-ui'
import { createMobileController } from './mobile-runtime.js'

// Step 8.2.61: Log out ends the session on the server, forgets the person's records on the page and goes to the login page.
const module = { id: 'viewer', role: { id: 'viewer', landing: 'inbox', label: 'Viewer' }, routes: [{ id: 'inbox', label: 'Inbox' }], platform: { roles: ['reviewer'], routes: { inbox: [{ id: 'cases', label: 'Current cases', path: '/v1/cases' }] } } }
const response = (body, status = 200) => ({ status, json: async () => body })

const rig = ({ logout = () => response({ signedOut: true }), language } = {}) => {
  const calls = { logout: [], navigate: [], clear: 0 }
  const signInRedirect = { navigate: (url) => calls.navigate.push(url), recentlyRedirected: () => false, mark() {}, clear: () => { calls.clear += 1 } }
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', returnPath: '/inbox', signInRedirect, ...(language ? { locale: language } : {}), fetchImpl: async (url, options) => {
    const path = new URL(url).pathname
    if (path.endsWith('/session')) return response({ actor: { id: 'reviewer-1', roles: ['reviewer'] } })
    if (path === '/v1/platform/auth/logout') {
      // The real route answers 415 JSON_REQUIRED unless the request says it is JSON, and it must carry the session cookie.
      if (!/application\/json/.test(options?.headers?.['content-type'] || '') || options?.credentials !== 'include') return response({ error: { code: 'JSON_REQUIRED' } }, 415)
      calls.logout.push(options?.method); return logout()
    }
    return response({ data: { marker: 'Maya private record' } })
  } } })
  return { store, calls }
}
const LOG_OUT = /data-action="log-out"/g

test('a signed-in person sees Log out in the rail and in the narrow-screen menu, once each', async () => {
  const { store } = rig()
  await store.ready
  const markup = renderAppHtml(store.getState(), store.meta)
  assert.equal((markup.match(LOG_OUT) || []).length, 2, 'the rail and the compact menu')
  assert.match(markup, /<nav class="rail-logout-link" aria-label="Log out"><button type="button" class="rail-item" data-action="log-out">Log out<\/button><\/nav>/)
})

test('nobody signed in, or a host with no login page, shows no Log out', async () => {
  const signedOut = createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async () => response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401) } })
  await signedOut.ready
  assert.doesNotMatch(renderAppHtml(signedOut.getState(), signedOut.meta), LOG_OUT)
  const { store } = rig()
  await store.ready
  assert.doesNotMatch(renderAppHtml(store.getState(), { ...store.meta, loginUrl: undefined }), LOG_OUT)
})

test('Log out has Spanish copy, and the failure notice does too', async () => {
  const { store } = rig({ language: 'es' })
  await store.ready
  assert.match(renderAppHtml(store.getState(), store.meta), /data-action="log-out">Cerrar sesión<\/button>/)
  const failing = rig({ language: 'es', logout: () => response({}, 503) })
  await failing.store.ready
  await failing.store.logOut()
  assert.match(failing.store.getState().flash.text, /No se pudo cerrar la sesión/)
})

test('logging out posts to the logout route, clears the person\'s records and names the login page', async () => {
  const { store, calls } = rig()
  await store.ready
  assert.match(renderAppHtml(store.getState(), store.meta), /Maya private record/)
  const clearedAtLoad = calls.clear
  const result = await store.logOut()
  assert.deepEqual(calls.logout, ['POST'])
  assert.deepEqual(result, { ok: true, loginUrl: 'https://college.example/v1/platform/auth/sign-in?returnTo=%2Finbox' })
  const state = store.getState()
  assert.equal(state.actor, null)
  assert.deepEqual(state.resources, {})
  assert.equal(state.identity.status, 'signing-in')
  assert.doesNotMatch(renderAppHtml(state, store.meta), /Maya private record|reviewer-1/)
  assert.equal(calls.clear, clearedAtLoad + 1, 'the once-only sign-in redirect mark is cleared')
})

test('a session that had already ended is treated as logged out', async () => {
  const { store } = rig({ logout: () => response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401) })
  await store.ready
  assert.equal((await store.logOut()).ok, true)
  assert.equal(store.getState().actor, null)
})

test('if the server cannot be reached the person stays signed in and is told so', async () => {
  for (const logout of [() => response({ error: { code: 'X' } }, 503), () => { throw new Error('offline') }]) {
    const { store, calls } = rig({ logout })
    await store.ready
    const clearedAtLoad = calls.clear
    const result = await store.logOut()
    assert.deepEqual(result, { ok: false, code: 'LOGOUT_FAILED' })
    assert.equal(store.getState().actor.id, 'reviewer-1')
    assert.equal(store.getState().flash.tone, 'warn')
    assert.match(store.getState().flash.text, /could not be logged out/)
    assert.match(renderAppHtml(store.getState(), store.meta), /Maya private record/)
    assert.equal(calls.clear, clearedAtLoad, 'nothing is cleared when logging out failed')
  }
})

test('the Log out button goes to the login page once, and not at all when logging out failed', async () => {
  const ok = rig()
  await ok.store.ready
  await ok.store.meta.bindings.click['log-out']()
  assert.deepEqual(ok.calls.navigate, ['https://college.example/v1/platform/auth/sign-in?returnTo=%2Finbox'])
  const bad = rig({ logout: () => response({}, 503) })
  await bad.store.ready
  await bad.store.meta.bindings.click['log-out']()
  assert.deepEqual(bad.calls.navigate, [])
})

test('with nobody signed in there is nothing to log out of', async () => {
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async () => response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401) } })
  await store.ready
  assert.deepEqual(await store.logOut(), { ok: false, code: 'NOT_SIGNED_IN' })
})

test('the narrow-screen mobile home menu has Log out too, and not when nobody is signed in', async () => {
  const withCards = { ...module, mobile: { cards: [{ id: 'a', route: 'inbox', title: 'Card a', summary: 'Summary a', questions: ['What about a?'] }] } }
  const make = (actor) => createHost({ modules: [withCards], platform: { url: 'https://college.example', fetchImpl: async (url) => (new URL(url).pathname.endsWith('session') ? (actor ? response({ actor }) : response({ error: { code: 'UNAUTHENTICATED' } }, 401)) : response({ data: { rows: [] } })) } })
  const store = make({ id: 'reviewer-1', roles: ['reviewer'] })
  await store.ready
  const page = toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))
  assert.match(page, /data-container="mobile-menu"/, 'this is the mobile home')
  const menu = /<nav class="ds-mobile__menu"[\s\S]*?<\/nav>/.exec(page)[0]
  assert.equal((menu.match(LOG_OUT) || []).length, 1)
  const out = make(null)
  await out.ready
  assert.doesNotMatch(toHtml(renderApp(out.getState(), out.meta, '', { narrow: true })), LOG_OUT)
})

test('Log out stays usable on an offline or stale page, while other actions stay blocked', async () => {
  const { store } = rig()
  await store.ready
  const window = new EventTarget(), document = new EventTarget()
  window.navigator = { onLine: true, language: 'en' }; window.matchMedia = () => ({ matches: false })
  document.documentElement = { lang: 'en' }; document.visibilityState = 'visible'
  const controller = createMobileController({ store, onChange() {}, windowObject: window, documentObject: document })
  controller.start()
  window.navigator.onLine = false; window.dispatchEvent(new Event('offline'))
  const button = (action) => ({ dataset: { action }, disabled: false, closest(selector) { return selector === '[data-action]' ? this : null } })
  const logOut = button('log-out'), other = button('api-submit')
  controller.updateControls({ querySelectorAll: () => [logOut, other] })
  assert.equal(logOut.disabled, false)
  assert.equal(other.disabled, true)
  const allowed = (target) => controller.allowEvent({ type: 'click', target, preventDefault() {}, stopImmediatePropagation() {} })
  assert.equal(allowed(logOut), true)
  assert.equal(allowed(other), false)
  controller.stop()
})

test('the Log out button follows next from the answer: the configured address or the platform sign-out page', async () => {
  for (const next of ['https://www.college.example/goodbye', '/v1/platform/auth/signed-out']) {
    const { store, calls } = rig({ logout: () => response({ signedOut: true, next }) })
    await store.ready
    assert.equal((await store.logOut()).next, next)
    const again = rig({ logout: () => response({ signedOut: true, next }) })
    await again.store.ready
    await again.store.meta.bindings.click['log-out']()
    assert.deepEqual(again.calls.navigate, [next])
  }
})

test('a next that is not https or a path on this origin is ignored, and the login page is used', async () => {
  for (const next of ['http://evil.example/', 'javascript:alert(1)', '//evil.example/', '/\\evil.example', 'https://u:p@evil.example/', 'data:text/html,x', '', 5, null, `https://x.example/${'a'.repeat(2100)}`, 'https://x.example/a b']) {
    const { store, calls } = rig({ logout: () => response({ signedOut: true, next }) })
    await store.ready
    await store.meta.bindings.click['log-out']()
    assert.deepEqual(calls.navigate, ['https://college.example/v1/platform/auth/sign-in?returnTo=%2Finbox'], String(next).slice(0, 30))
  }
})
