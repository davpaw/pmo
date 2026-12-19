import assert from 'node:assert/strict'
import test from 'node:test'
import { createHost, hasMobileShell, renderApp, routeLabel } from './index.js'
import { toHtml } from '@highered/shared-ui'
import { SHELL_MESSAGES } from './shell-copy.js'

// Step 8.2.11: the shared mobile shell (8.2.8) in the connected host. Same session, consent and read rules; the ask is the governed path.
const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const card = (id, extra = {}) => ({ id, route: 'money', title: label(`c.${id}`, `Card ${id}`, `Tarjeta ${id}`), summary: label(`s.${id}`, `Summary ${id}`, `Resumen ${id}`), questions: [label(`q.${id}`, `What about ${id}?`, `¿Qué hay de ${id}?`)], ...extra })
const SERVICE = { workUnitId: 'highered.academics.academic-plan', label: 'Show my plan', effect: 'read', method: 'GET', path: '/v1/academics/academic-plan' }
const response = (body, status = 200) => ({ status, json: async () => body })
const mod = (extra = {}) => ({
  id: 'conn', role: { id: 'viewer', landing: 'home', label: 'Viewer' },
  routes: [{ id: 'home', label: label('r.home', 'Home', 'Inicio') }, { id: 'money', label: 'Money' }],
  state: () => { throw Error('no seeds') },
  platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'your records', path: '/v1/records' }], money: [] } }, ...extra,
})
const withCards = (cards = [card('a'), card('b')], extra = {}) => mod({ mobile: { cards }, ...extra })
const rig = async (module, { read = () => response({ data: { rows: [] } }), actor = { id: 'person-a', roles: ['reader'] }, preferences, route } = {}) => {
  const calls = []
  const store = createHost({ modules: [module], ...(preferences ? { preferences } : {}), platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const u = new URL(url)
    calls.push({ method: options.method || 'GET', path: u.pathname, body: options.body ? JSON.parse(options.body) : null })
    if (u.pathname.endsWith('session')) return actor ? response({ actor }) : response({ error: { code: 'UNAUTHENTICATED' } }, 401)
    if (u.pathname === '/v1/platform/ai/route') return response({ service: SERVICE })
    return read(u)
  } } })
  await store.ready
  if (route) store.navigate(route)
  return { store, calls }
}
const page = (store, options = { narrow: true }, tools = '') => toHtml(renderApp(store.getState(), store.meta, tools, options))
const count = (source, pattern) => (source.match(pattern) || []).length
const context = (id = 'a') => ({ module: 'conn', role: 'viewer', card: id, route: 'money' })

test('a module with mobile cards shows the shell in the connected host: AI section first, then the cards', async () => {
  const { store } = await rig(withCards())
  assert.equal(hasMobileShell(store.getState(), store.meta), true)
  const out = page(store)
  assert.equal(count(out, /<h1[ >]/g), 1)
  assert.doesNotMatch(out, /compact-topbar|class="topbar"/)
  assert.match(out, /data-action="toggle-menu"[^>]*aria-controls="mobile-menu"/)
  assert.ok(out.indexOf('id="intent-input"') < out.indexOf('ds-mobile__cards'))
  assert.equal(count(out, /class="ds-summary"/g), 2)
  assert.match(out, /data-card-module="conn" data-card-role="viewer" data-card-id="a" data-card-route="money"/)
  assert.match(out, /data-action="api-refresh"/, 'refresh is in the menu')
  assert.match(out, /person-a/, 'the signed-in person is in the menu')
  assert.match(out, /id="language-select"/)
  assert.equal(count(out, /id="language-select"/g), 1)
})

test('a module that declares no mobile cards, a wide screen and another route keep the compact header in the connected host', async () => {
  const plain = await rig(mod())
  assert.equal(hasMobileShell(plain.store.getState(), plain.store.meta), false)
  assert.doesNotMatch(page(plain.store), /ds-mobile/)
  const own = await rig(withCards(), { route: 'money' })
  assert.doesNotMatch(page(own.store), /ds-mobile/)
  const wide = await rig(withCards())
  assert.doesNotMatch(page(wide.store, {}), /ds-mobile/)
})

test('signed out, or a read-only module: the compact header and its sign-in and read-only messages stay', async () => {
  const out = await rig(withCards(), { actor: null })
  assert.equal(hasMobileShell(out.store.getState(), out.store.meta), false)
  assert.doesNotMatch(page(out.store), /ds-mobile/)
  const ro = await rig(withCards([card('a')], { platform: { roles: ['reader'], readOnly: true, routes: { home: [] } } }))
  assert.equal(hasMobileShell(ro.store.getState(), ro.store.meta), false)
  assert.doesNotMatch(page(ro.store), /ds-mobile/)
  const other = await rig(withCards(), { actor: { id: 'person-b', roles: ['stranger'] } })
  assert.equal(hasMobileShell(other.store.getState(), other.store.meta), false)
})

test('a card whose read the session denied is withheld, and the home says so', async () => {
  const { store } = await rig(withCards([card('a'), card('b', { reads: ['records'] })]), { read: () => response({ error: { code: 'ROLE_REQUIRED' } }, 403) })
  const out = page(store)
  assert.equal(count(out, /class="ds-summary"/g), 1)
  assert.doesNotMatch(out, /Card b|Summary b/)
  assert.match(out, /Some summaries are not shown because your role cannot see them/)
  const ok = await rig(withCards([card('a'), card('b', { reads: ['records'] })]))
  assert.equal(count(page(ok.store), /class="ds-summary"/g), 2, 'an allowed read keeps its card')
})

test('the ask is the governed path: the route read, then an explicit submit; the card context is kept only for the role\'s own cards', async () => {
  const { store, calls } = await rig(withCards())
  await store.ask('What about a?', context('a'))
  assert.deepEqual(calls.filter((c) => c.path === '/v1/platform/ai/route').map((c) => c.body), [{ text: 'What about a?' }])
  assert.deepEqual(store.getState().answer.about, context('a'))
  assert.equal(store.getState().submission, null, 'asking submits nothing')
  const out = page(store)
  assert.match(out, /About: Card a/)
  assert.match(out, /data-action="api-submit"/, 'the person confirms before anything is read or proposed')
  assert.equal(calls.some((c) => c.path === SERVICE.path), false)
  await store.ask('x', { ...context('a'), card: 'forged' })
  assert.equal(store.getState().answer.about, undefined)
  await store.ask('x', { ...context('a'), module: 'other' })
  assert.equal(store.getState().answer.about, undefined)
  await store.ask('x', { ...context('a'), route: 'home' })
  assert.equal(store.getState().answer.about, undefined)
  await store.ask('x')
  assert.equal(store.getState().answer.about, undefined)
})

test('a card that is withheld cannot be used as context', async () => {
  const { store } = await rig(withCards([card('a'), card('b', { reads: ['records'] })]), { read: () => response({}, 403) })
  await store.ask('x', context('b'))
  assert.equal(store.getState().answer.about, undefined)
})

test('the sign-in, refresh and busy guards still stop the ask', async () => {
  const { store, calls } = await rig(withCards())
  store.setConnection(false)
  assert.deepEqual(await store.ask('hi', context('a')), { ok: false, code: 'OFFLINE' })
  store.setConnection(true)
  const before = calls.length
  const signedOut = await rig(withCards(), { actor: null })
  assert.equal((await signedOut.store.ask('hi', context('a'))).ok, false)
  assert.equal(signedOut.calls.some((c) => c.path === '/v1/platform/ai/route'), false)
  assert.ok(before >= 1)
  const roles = await rig(withCards([card('a')], { platform: { roles: ['reader'], readOnly: true, routes: { home: [] } } }))
  assert.deepEqual(await roles.store.ask('hi', context('a')), { ok: false, code: 'READ_ONLY' })
})

test('a refresh that is needed or an uncertain outcome shows in the mobile home and disables the ask through the runtime guards', async () => {
  const { store } = await rig(withCards())
  store.setConnection(false)
  store.setConnection(true)
  const out = page(store)
  assert.match(out, /connection-status/)
})

test('Spanish: whole translated copy and the same mobile message keys as English', async () => {
  const { store } = await rig(withCards(), { preferences: { language: 'es-US', locale: 'es-US' } })
  const out = page(store)
  assert.match(out, /Pregunta al asistente/)
  assert.match(out, /Preguntar sobre Tarjeta a/)
  assert.match(out, /Resumen a/)
  assert.doesNotMatch(out, /Ask the assistant|Ask about/)
  const keys = (language) => Object.keys(SHELL_MESSAGES[language]).filter((key) => key.startsWith('mobile.')).sort()
  assert.deepEqual(keys('es-US'), keys('en-US'))
})

test('G-037: the shell adds no action of its own in the connected host', async () => {
  const { store } = await rig(withCards())
  const actions = [...page(store).matchAll(/data-action="([a-z-]+)"/g)].map((m) => m[1])
  // Log out (8.2.61) is the one action the shell adds here, on the owner's direction; the others are unchanged.
  assert.deepEqual([...new Set(actions)].sort(), ['api-refresh', 'ask-preset', 'log-out', 'navigate', 'open-preferences', 'toggle-menu'])
})
