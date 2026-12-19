import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'
import { createMobileController } from './mobile-runtime.js'

// Step 8.2.60: coming back to a hidden page refreshes the session and records itself, as the Refresh button does.
const module = { id: 'viewer', role: { id: 'viewer', landing: 'inbox', label: 'Viewer' }, routes: [{ id: 'inbox', label: 'Inbox' }], platform: { roles: ['reviewer'], routes: { inbox: [{ id: 'cases', label: 'Current cases', path: '/v1/cases' }] }, domain: { allows: (path, method) => path === '/v1/case/approve' && method === 'POST' } } }
const response = (body, status = 200) => ({ status, json: async () => body })
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

const rig = (handler) => {
  const counts = { session: 0, cases: 0 }
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', now: () => '2026-12-04T12:00:00Z', fetchImpl: async (url, options) => {
    const path = new URL(url).pathname
    if (path.endsWith('/session')) { counts.session += 1; return response({ actor: { id: 'reviewer', roles: ['reviewer'] } }) }
    if (path === '/v1/cases') counts.cases += 1
    return handler ? handler(path, options) : response({ data: { marker: 'loaded' } })
  } } })
  return { store, counts }
}
const page = () => {
  const window = new EventTarget(), document = new EventTarget()
  window.navigator = { onLine: true, language: 'en' }; window.matchMedia = () => ({ matches: false })
  document.documentElement = { lang: 'en' }; document.visibilityState = 'visible'
  const hide = () => { document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange')) }
  const show = () => { document.visibilityState = 'visible'; document.dispatchEvent(new Event('visibilitychange')) }
  return { window, document, hide, show }
}
const start = (store, env) => { const mobile = createMobileController({ store, onChange() {}, windowObject: env.window, documentObject: env.document }); mobile.start(); return mobile }

test('returning to a hidden page refreshes the session and records without a button press', async () => {
  const { store, counts } = rig()
  await store.ready
  const before = { ...counts }
  const env = page(); const mobile = start(store, env)
  env.hide(); env.show()
  assert.equal(store.getState().connection.needsRefresh, true, 'stale at the instant of return')
  await settle()
  assert.equal(counts.session, before.session + 1, 'the session was read again')
  assert.equal(counts.cases, before.cases + 1, 'the records were read again')
  const now = store.getState()
  assert.equal(now.connection.needsRefresh, false)
  assert.equal(now.identity.status, 'loaded')
  assert.equal(now.resources.cases.stale, undefined)
  assert.doesNotMatch(renderAppHtml(now, store.meta), /connection changed|Refresh your session/i)
  mobile.stop()
})

test('a page restored from the back-forward cache refreshes itself too', async () => {
  const { store, counts } = rig()
  await store.ready
  const before = counts.session
  const env = page(); const mobile = start(store, env)
  const restored = new Event('pageshow'); restored.persisted = true; env.window.dispatchEvent(restored)
  await settle()
  assert.equal(counts.session, before + 1)
  assert.equal(store.getState().connection.needsRefresh, false)
  mobile.stop()
})

test('a hidden page that is shown while offline keeps the stale notice and does not read', async () => {
  const { store, counts } = rig()
  await store.ready
  const env = page(); const mobile = start(store, env)
  env.window.navigator.onLine = false; env.window.dispatchEvent(new Event('offline'))
  const before = { ...counts }
  env.hide(); env.show()
  await settle()
  assert.deepEqual(counts, before)
  assert.equal(store.getState().connection.needsRefresh, true)
  assert.match(renderAppHtml(store.getState(), store.meta), /offline|Previously loaded/i)
  mobile.stop()
})

test('if the refresh on return fails, the stale notice and the Refresh button stay', async () => {
  let down = false
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async (url) => {
    if (down) throw new Error('network down')
    return new URL(url).pathname.endsWith('/session') ? response({ actor: { id: 'reviewer', roles: ['reviewer'] } }) : response({ data: { marker: 'loaded' } })
  } } })
  await store.ready
  const env = page(); const mobile = start(store, env)
  down = true
  env.hide(); env.show()
  await settle()
  assert.equal(store.getState().connection.needsRefresh, true)
  assert.match(renderAppHtml(store.getState(), store.meta), /data-action="api-refresh"/)
  down = false
  await store.refresh()
  assert.equal(store.getState().connection.needsRefresh, false, 'the button still recovers')
  mobile.stop()
})

test('a change in flight when the page returns is not refreshed over: its outcome stays unknown for the person to reconcile', async () => {
  let release
  const { store, counts } = rig((path, options) => (options?.method === 'POST' ? new Promise((resolve) => { release = () => resolve(response({ approved: true })) }) : response({ data: { marker: 'loaded' } })))
  await store.ready
  const env = page(); const mobile = start(store, env)
  // A change is a suggestion the person confirms; start one through the same path the screen uses.
  const sending = store.change('/v1/case/approve', {})
  await settle()
  const before = counts.session
  env.hide(); env.show()
  await settle()
  assert.equal(counts.session, before, 'no automatic session read while the outcome is unknown')
  assert.equal(store.getState().connection.uncertain, true)
  assert.equal(store.getState().connection.needsRefresh, true)
  release?.(); await sending.catch(() => {})
  mobile.stop()
})

test('hiding and showing again refreshes once per return, not once per event', async () => {
  const { store, counts } = rig()
  await store.ready
  const before = counts.session
  const env = page(); const mobile = start(store, env)
  env.show(); env.show()
  await settle()
  assert.equal(counts.session, before, 'a visible event with no hidden period is not a return')
  env.hide(); env.show(); await settle()
  env.hide(); env.show(); await settle()
  assert.equal(counts.session, before + 2)
  mobile.stop()
})
