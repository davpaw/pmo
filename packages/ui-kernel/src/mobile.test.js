import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { webcrypto } from 'node:crypto'
import { createHash } from 'node:crypto'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'
import { appIcon, installablePilot, publicAssetWorker } from './pwa-build.js'
import { createMobileController } from './mobile-runtime.js'
import { MOBILE_MESSAGES, mobileMessage, checkedAt } from './mobile-copy.js'

const module = { id: 'viewer', role: { id: 'viewer', landing: 'inbox', label: 'Viewer' }, routes: [{ id: 'inbox', label: 'Inbox' }], platform: { roles: ['reviewer'], routes: { inbox: [{ id: 'cases', label: 'Current cases', path: '/v1/cases' }] }, domain: { allows: (path, method) => path === '/v1/case/approve' && method === 'POST' } } }
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (handler, extra = {}) => createHost({ modules: [module], platform: { url: 'https://college.example', now: () => '2026-12-04T12:00:00Z', ...extra, fetchImpl: async (url, options) => {
  const path = new URL(url).pathname
  if (path.endsWith('/session')) return response({ actor: { id: 'reviewer', roles: ['reviewer'] } })
  return handler(path, options)
} } })

test('offline reads stay visibly stale in memory; all decisions wait for an explicit fresh session/record read', async () => {
  let reads = 0, writes = 0
  const store = rig((_path, options) => { if (options.method === 'POST') { writes++; return response({ approved: true }) } reads++; return response({ data: { marker: 'previously loaded' } }) })
  await store.ready
  store.setConnection(false)
  assert.equal(store.getState().resources.cases.stale, true)
  assert.match(renderAppHtml(store.getState(), store.meta), /Previously loaded data|previously loaded/)
  assert.match(renderAppHtml(store.getState(), store.meta), /You are offline/)
  assert.equal((await store.change('/v1/case/approve', {})).code, 'OFFLINE')
  assert.equal((await store.ask('Approve')).code, 'OFFLINE')
  store.setConnection(true)
  assert.equal((await store.change('/v1/case/approve', {})).code, 'RECONCILIATION_REQUIRED')
  assert.equal(writes, 0); assert.equal(reads, 1, 'reconnection triggers no automatic requests')
  await store.refresh()
  assert.equal(store.getState().connection.needsRefresh, false)
  assert.equal(store.getState().connection.lastCheckedAt, '2026-12-04T12:00:00Z')
  await store.change('/v1/case/approve', {})
  assert.equal(writes, 1)
})

test('a quiet read that the platform does not answer does not hold the refresh-needed state, while a plain read still does', async () => {
  const quietModule = { ...module, platform: { ...module.platform, routes: { inbox: [{ id: 'cases', label: 'Current cases', path: '/v1/cases' }, { id: 'summary', label: 'Summary', path: '/v1/summary', quiet: true }] } } }
  const open = (failing) => createHost({ modules: [quietModule], platform: { url: 'https://college.example', now: () => '2026-12-04T12:00:00Z', fetchImpl: async (url) => {
    const path = new URL(url).pathname
    if (path.endsWith('/session')) return response({ actor: { id: 'reviewer', roles: ['reviewer'] } })
    return path === failing ? response({ error: { code: 'NOT_FOUND' } }, 404) : response({ data: { marker: 'ok' } })
  } } })
  for (const [failing, cleared] of [['/v1/summary', true], ['/v1/cases', false]]) {
    const store = open(failing); await store.ready
    store.setConnection(false); store.setConnection(true)
    assert.equal(store.getState().connection.needsRefresh, true)
    await store.refresh()
    assert.equal(store.getState().connection.needsRefresh, !cleared, `${failing} fails`)
    assert.equal(store.getState().resources.summary.status === 'loaded', failing !== '/v1/summary')
  }
})

test('connection loss after dispatch never records a late acknowledgement or retries, and requires reviewed current records', async () => {
  let finish, writes = 0
  const store = rig((_path, options) => options.method === 'POST' ? (writes++, new Promise((resolve) => { finish = resolve })) : response({ data: { status: writes ? 'approved' : 'awaiting_approval' } }))
  await store.ready
  const decision = store.change('/v1/case/approve', { rationale: 'Reviewed.' })
  store.setConnection(false)
  assert.equal(store.getState().connection.uncertain, true)
  finish(response({ status: 'approved' }))
  await decision
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /The server recorded the change/)
  assert.match(renderAppHtml(store.getState(), store.meta), /may have reached/)
  store.setConnection(true)
  assert.equal(writes, 1)
  assert.equal(store.reconcileConnection().ok, false)
  await store.refresh()
  assert.equal((await store.change('/v1/case/approve', {})).code, 'RECONCILIATION_REQUIRED')
  assert.equal(store.reconcileConnection().ok, true)
  assert.equal(writes, 1, 'checking current records never replays an approval')
})

test('network failure without an offline browser event is still uncertain; an offline startup reads no identity or fixture data', async () => {
  const store = rig((_path, options) => { if (options.method === 'POST') throw Error('Lost after dispatch'); return response({ data: { found: false } }) })
  await store.ready; await store.change('/v1/case/approve', {})
  assert.equal(store.getState().connection.uncertain, true)
  assert.equal(store.getState().connection.needsRefresh, true)
  let calls = 0
  const offline = createHost({ modules: [module], platform: { url: 'https://college.example', online: false, fetchImpl: async () => { calls++; return response({}) } } })
  await offline.ready
  assert.equal(calls, 0)
  assert.equal(offline.getState().actor, null)
  assert.doesNotMatch(renderAppHtml(offline.getState(), offline.meta), /Fixture data|Sign in with your college/)
})

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const workerRig = ({ corrupt = false } = {}) => {
  const prefix = 'highered-test-', cacheName = `${prefix}new`, handlers = {}, stores = new Map([['highered-test-active', new Map()], ['highered-test-waiting', new Map()], ['other-app', new Map()]])
  const html = '<html>Public shell only</html>', js = 'console.log("public code")'
  const assets = [{ path: '/', text: html }, { path: '/index.html', text: html }, { path: '/assets/app.js', text: js }].map(({ path, text }) => ({ path, text, size: Buffer.byteLength(text), hash: digest(text) }))
  const requests = []
  const caches = { async keys() { return [...stores.keys()] }, async delete(key) { return stores.delete(key) }, async open(key) { if (!stores.has(key)) stores.set(key, new Map()); const cache = stores.get(key); return { async put(url, value) { cache.set(url, value) }, async match(url) { return cache.get(url)?.clone() } } } }
  const context = { self: { location: { origin: 'https://college.example' }, clients: { async claim() {} }, addEventListener(type, handler) { handlers[type] = handler } }, caches, URL, Response, Uint8Array, Map, Promise, crypto: webcrypto, fetch: async (url, options) => { requests.push({ url, options }); const entry = assets.find((a) => new URL(a.path, 'https://college.example').href === url); return new Response(corrupt ? 'private canary from redirected identity' : entry.text, { headers: { 'content-type': entry.path.endsWith('.js') ? 'text/javascript' : 'text/html' } }) } }
  vm.runInNewContext(`(${publicAssetWorker.toString()})(${JSON.stringify({ prefix, cacheName, base: '/', assets: assets.map(({ text, ...entry }) => entry) })})`, context)
  const life = (type) => { let pending; handlers[type]({ waitUntil(promise) { pending = promise } }); return pending }
  return { handlers, stores, requests, life, cacheName }
}

test('worker caches only build-pinned public bytes; API/auth/query/mutation requests are untouched and foreign caches survive', async () => {
  const worker = workerRig(); await worker.life('install')
  assert.deepEqual([...worker.stores.keys()].sort(), ['highered-test-active', 'highered-test-new', 'other-app'])
  assert.ok(worker.requests.every((r) => r.options.credentials === 'omit' && r.options.redirect === 'error'))
  for (const [method, url, mode] of [['GET', '/v1/platform/auth/session', 'cors'], ['POST', '/v1/case/approve', 'cors'], ['GET', '/?person=private', 'navigate'], ['GET', '/v1/logout', 'navigate']]) {
    let intercepted = false
    worker.handlers.fetch({ request: { method, url: `https://college.example${url}`, mode }, respondWith() { intercepted = true } })
    assert.equal(intercepted, false, `${method} ${url}`)
  }
  let cached
  worker.handlers.fetch({ request: { method: 'GET', url: 'https://college.example/#/viewer/inbox', mode: 'navigate' }, respondWith(promise) { cached = promise } })
  assert.match(await (await cached).text(), /Public shell only/)
  await worker.life('activate')
  assert.deepEqual([...worker.stores.keys()].sort(), ['highered-test-new', 'other-app'])
  assert.doesNotMatch(publicAssetWorker.toString(), /self\.skipWaiting\(|sync'|\.reload\(/)
})

test('mismatched public responses fail installation and are never retained as offline records', async () => {
  const worker = workerRig({ corrupt: true })
  await assert.rejects(worker.life('install'), /size mismatch|integrity mismatch/)
  assert.equal(worker.stores.has(worker.cacheName), false)
  assert.ok(worker.stores.has('other-app'))
})

test('generated install metadata honors base paths, validates icons and refuses unbounded caches', () => {
  const plugin = installablePilot({ id: 'test', name: 'HigherEd Test' }), emitted = []
  plugin.configResolved({ base: '/phone/' })
  plugin.generateBundle.call({ emitFile(file) { emitted.push(file) } }, {}, { 'index.html': { type: 'asset', source: '<html>Public</html>' }, 'assets/app.js': { type: 'chunk', code: 'console.log("public")' }, 'assets/private.map': { type: 'asset', source: 'excluded' } })
  const manifest = JSON.parse(emitted.find((f) => f.fileName === 'manifest.webmanifest').source)
  assert.equal(manifest.scope, '/phone/'); assert.equal(manifest.start_url, '/phone/'); assert.equal(manifest.display, 'standalone')
  assert.deepEqual(manifest.icons.map((i) => i.sizes), ['192x192', '512x512'])
  assert.doesNotMatch(emitted.find((f) => f.fileName === 'service-worker.js').source, /private\.map/)
  const png = appIcon(192)
  assert.equal(png.readUInt32BE(16), 192); assert.equal(png.readUInt32BE(20), 192)
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  assert.throws(() => plugin.generateBundle.call({ emitFile() {} }, {}, { 'index.html': { type: 'asset', source: 'x'.repeat(17 * 1024 * 1024) } }), /exceeds/)
})

test('installation events never force a reload or silently activate an update; status messages retain complete translation keys', async () => {
  const window = new EventTarget(), registration = new EventTarget()
  registration.waiting = {}; registration.installing = new EventTarget()
  window.navigator = { onLine: true, language: 'es', serviceWorker: { controller: {}, register: async () => registration, ready: Promise.resolve() } }
  window.isSecureContext = true; window.matchMedia = () => ({ matches: false })
  let renders = 0
  const controller = createMobileController({ store: { getState: () => ({ remote: true }), setConnection() {} }, onChange() { renders++ }, windowObject: window, documentObject: { documentElement: { lang: 'en' } }, installable: true, production: true })
  controller.start(); await new Promise((resolve) => setImmediate(resolve))
  assert.equal(controller.state.update, true); assert.equal(controller.state.ready, true); assert.ok(renders)
  controller.stop()
  assert.deepEqual(Object.keys(MOBILE_MESSAGES.en).sort(), Object.keys(MOBILE_MESSAGES.es).sort())
  assert.match(mobileMessage('offline', 'es-MX'), /conexión/)
  assert.match(mobileMessage('refreshed', 'en', { time: 'test' }), /test/)
  assert.ok(checkedAt('2026-12-04T12:00:00Z', 'es-MX'))
})


test('a refreshed different identity receives no previous records or uncertain-decision state', async () => {
  let actor = 'person-a'
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async (url, options) => {
    if (url.endsWith('/session')) return response({ actor: { id: actor, roles: ['reviewer'] } })
    if (options.method === 'POST') throw Error('Unknown result for A')
    return response({ data: { marker: actor === 'person-a' ? 'private-person-a-record' : 'person-b-record' } })
  } } })
  await store.ready; await store.change('/v1/case/approve', {})
  assert.equal(store.getState().connection.uncertain, true)
  actor = 'person-b'; await store.refresh()
  assert.equal(store.getState().connection.uncertain, false)
  assert.equal(store.getState().connection.needsRefresh, false)
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /private-person-a-record|may have reached/)
})


test('a confirmed decision stays confirmed when the following record refresh loses connectivity', async () => {
  let approved = false
  const store = rig((_path, options) => {
    if (options.method === 'POST') { approved = true; return response({ status: 'approved' }) }
    if (approved) throw Error('Read failed after the acknowledgement')
    return response({ data: { status: 'awaiting_approval' } })
  })
  await store.ready; await store.change('/v1/case/approve', { rationale: 'Reviewed.' })
  assert.equal(store.getState().connection.needsRefresh, true)
  assert.equal(store.getState().connection.uncertain, false)
  assert.match(store.getState().flash.text, /server recorded/)
})


test('restoring a frozen or backgrounded page makes its records stale until session revalidation', async () => {
  const store = rig(() => response({ data: { status: 'awaiting_approval' } }))
  await store.ready
  const window = new EventTarget(), document = new EventTarget()
  window.navigator = { onLine: true, language: 'en' }; window.matchMedia = () => ({ matches: false })
  document.documentElement = { lang: 'en' }; document.visibilityState = 'visible'
  const mobile = createMobileController({ store, onChange() {}, windowObject: window, documentObject: document })
  mobile.start()
  document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange'))
  document.visibilityState = 'visible'; document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(store.getState().connection.needsRefresh, true)
  assert.equal((await store.change('/v1/case/approve', {})).code, 'RECONCILIATION_REQUIRED')
  await store.refresh()
  assert.equal(store.getState().connection.needsRefresh, false)
  const restored = new Event('pageshow'); restored.persisted = true; window.dispatchEvent(restored)
  assert.equal(store.getState().connection.needsRefresh, true)
  mobile.stop()
})

test('Atlas authentication recovery stays usable after visibility return while domain writes stay blocked', async () => {
  const window = new EventTarget(), document = new EventTarget()
  window.navigator = { onLine: true, language: 'en' }
  document.documentElement = { lang: 'en' }; document.visibilityState = 'visible'
  const store = createHost({ hostViews: [{ id: 'atlas', label: 'Atlas', keyChallenge: true, audience: ['institution-admin'], view: () => '' }], platform: { url: 'https://college.example', fetchImpl: async () => response({ error: { code: 'ATLAS_KEY_REQUIRED' } }, 401) } })
  await store.ready
  const controller = createMobileController({ store, onChange() {}, windowObject: window, documentObject: document })
  controller.start()
  document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange'))
  document.visibilityState = 'visible'; document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(store.getState().connection.needsRefresh, true)
  const authForm = { dataset: { form: 'atlas-key' } }
  const target = (form, action) => ({ dataset: action ? { action } : {}, disabled: false, closest(selector) { if (selector === '[data-action]') return action ? this : null; if (selector === '[data-change]') return null; if (selector === 'form[data-form="atlas-key"]') return form?.dataset.form === 'atlas-key' ? form : null; return selector === 'form[data-form]' ? form : null } })
  const submit = target(authForm), cancel = target(authForm, 'atlas-auth-cancel'), retry = target(null, 'atlas-auth-retry'), domain = target({ dataset: { form: 'change-record' } })
  const allowed = (el, type = 'click') => controller.allowEvent({ type, target: el, preventDefault() {}, stopImmediatePropagation() {} })
  controller.updateControls({ querySelectorAll: () => [submit, cancel, retry, domain] })
  assert.equal(submit.disabled, false)
  assert.equal(allowed(submit, 'submit'), true)
  assert.equal(cancel.disabled, false)
  assert.equal(retry.disabled, false)
  assert.equal(domain.disabled, true)
  assert.equal(allowed(domain, 'submit'), false)
  window.navigator.onLine = false; window.dispatchEvent(new Event('offline'))
  submit.disabled = false
  controller.updateControls({ querySelectorAll: () => [submit, cancel, retry] })
  assert.equal(submit.disabled, true)
  assert.equal(allowed(submit, 'submit'), false)
  assert.equal(allowed(cancel), true)
  assert.equal(allowed(retry), true)
  controller.stop()
})

test('only authentication controls bypass stale, uncertain or unrelated busy guards; duplicate key submits stay blocked', () => {
  const form = { dataset: { form: 'atlas-key' } }
  const authTarget = { closest: selector => selector === 'form[data-form="atlas-key"]' || selector === 'form[data-form]' ? form : null }
  for (const patch of [{ needsRefresh: true }, { uncertain: true }, { busy: true }]) {
    const state = { remote: true, busy: patch.busy, connection: patch, atlasChallenge: { open: true, status: 'idle' } }
    const controller = createMobileController({ store: { getState: () => state }, onChange() {}, windowObject: { navigator: { onLine: true } }, documentObject: {} })
    const event = { type: 'submit', target: authTarget, preventDefault() {}, stopImmediatePropagation() {} }
    assert.equal(controller.allowEvent(event), true)
    assert.equal(controller.allowEvent({ ...event, target: { closest: () => null } }), false)
    for (const status of ['checking', 'submitting']) { state.atlasChallenge.status = status; assert.equal(controller.allowEvent(event), false) }
    assert.equal(state.connection.uncertain, patch.uncertain, 'authentication does not reconcile a domain decision')
  }
})
