import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, definePart, html, renderAppHtml, roleOf } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const advisor = defineModule({
  id: 'hv-advisor', role: roleOf('advisor', 'inbox'), routes: [{ id: 'inbox', label: 'Inbox', icon: 'I' }, { id: 'notes', label: 'Notes', icon: 'N' }],
  views: { inbox: () => html`<h1>Advisor inbox</h1>`, notes: () => html`<h1>Notes</h1>` }, grants: ['ledger.verify'],
})
const auditor = defineModule({ id: 'hv-auditor', role: roleOf('auditor', 'log'), routes: [{ id: 'log', label: 'Log', icon: 'L' }], views: { log: () => html`<h1>Log</h1>` } })
const overviewPart = definePart({
  id: 'overview-part',
  state: () => ({ overview: { picked: null } }),
  actions: (ctx) => ({ pickOverview: (id) => { ctx.set({ overview: { picked: id } }); return { ok: true } } }),
  drawers: { 'overview-item': (state, drawer, meta) => ({ title: `Item ${drawer.ref}`, body: html`<p>mode ${meta.mode}</p>` }) },
  bindings: { click: { 'overview-pick': (store, el) => store.pickOverview(el.dataset.ref) } },
})
const overview = { id: 'overview', label: 'All roles · Overview', audience: ['institution-admin'], part: overviewPart, view: (state, meta) => html`<h1>Overview in ${meta.mode} mode, picked ${state.overview.picked || 'nothing'}</h1>` }
const host = () => createHost({ modules: [advisor, auditor], clock, hostViews: [overview] })

test('a host-view-only entry has no role or grants and composes its existing part', () => {
  const store = createHost({ modules: [], hostViews: [overview], clock })
  assert.equal(store.getState().role, null)
  assert.equal(store.getState().hostView, 'overview')
  assert.equal(store.can('ledger.verify'), false)
  store.pickOverview('standalone')
  store.openDrawer('overview-item', 'standalone')
  assert.match(renderAppHtml(store.getState(), store.meta), /picked standalone/)
  assert.match(renderAppHtml(store.getState(), store.meta), /Item standalone/)
  assert.throws(() => createHost({ modules: [] }), /at least one module or host view/)
  assert.throws(() => createHost({ modules: [overviewPart], hostViews: [overview] }), /with a role/)
})

test('a host view opens without changing the role or its grants, and choosing a role leaves it', () => {
  const store = host()
  const before = { role: store.getState().role, can: store.can('ledger.verify') }
  assert.equal(store.openHostView('overview').ok, true)
  assert.equal(store.getState().hostView, 'overview')
  assert.equal(store.getState().role, before.role)
  assert.equal(store.can('ledger.verify'), before.can)
  assert.equal(store.setRole('auditor').ok, true)
  assert.equal(store.getState().hostView, null)
  assert.equal(store.getState().route, 'log')
  assert.equal(store.openHostView('overview').ok, true)
  assert.equal(store.setRole('advisor').ok, true)
  assert.equal(store.getState().route, 'inbox', 'a role opens on its landing page')
  store.openHostView('overview')
  assert.equal(store.navigate('notes').ok, true)
  assert.equal(store.getState().hostView, null)
  assert.deepEqual(store.openHostView('nope'), { ok: false, code: 'UNKNOWN_VIEW' })
})

test('a host view composes its part: state, actions and drawers', () => {
  const store = host()
  store.openHostView('overview')
  assert.equal(store.pickOverview('x').ok, true)
  store.openDrawer('overview-item', 'x')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /Overview in demo mode, picked x/)
  assert.match(out, /Item x/)
  assert.match(out, /mode demo/)
})

test('View as lists host views first, and a host view renders without the role rail', () => {
  const store = host()
  let out = renderAppHtml(store.getState(), store.meta)
  const roleSelect = out.match(/<select id="role-select"[^>]*>([\s\S]*?)<\/select>/)[1]
  const options = [...roleSelect.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(options, ['view:overview', 'advisor', 'auditor'])
  assert.match(out, /<option value="advisor" selected>/)
  store.openHostView('overview')
  out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /<option value="view:overview" selected>/)
  assert.doesNotMatch(out, /<option value="advisor" selected>/)
  assert.doesNotMatch(out, /class="rail"/)
  assert.match(out, /layout--host/)
})

test('host view ids may not clash with roles or each other, and a host view owns no role', () => {
  assert.throws(() => createHost({ modules: [advisor], clock, hostViews: [{ ...overview, id: 'advisor' }] }), /id of a role/)
  assert.throws(() => createHost({ modules: [advisor], clock, hostViews: [overview, overview] }), /share the id/)
  assert.throws(() => createHost({ modules: [advisor], clock, hostViews: [{ ...overview, part: advisor }] }), /may not own a role/)
  assert.throws(() => createHost({ modules: [advisor], clock, hostViews: [{ id: 'x' }] }), /needs an id, a label and a view/)
})

const apiModule = { id: 'api-viewer', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Records' }], platform: { roles: ['reader', 'institution-admin'], routes: { home: [] } } }
const apiRig = (roles) => createHost({
  modules: [apiModule], hostViews: [overview],
  platform: { url: 'https://college.example', fetchImpl: async (url) => ({ status: 200, json: async () => (new URL(url).pathname.endsWith('session') ? { actor: { id: 'person-a', roles } } : { data: {} }) }) },
})

test('on the platform API a host view opens only for its audience, in platform mode', async () => {
  const reader = apiRig(['reader'])
  await reader.ready
  assert.equal(reader.meta.mode, 'platform')
  assert.equal(reader.openHostView('overview').code, 'ROLE_REQUIRED')
  assert.doesNotMatch(renderAppHtml(reader.getState(), reader.meta), /view:overview/)
  assert.doesNotMatch(renderAppHtml(reader.getState(), reader.meta), /id="role-select"/)

  const admin = apiRig(['institution-admin'])
  await admin.ready
  assert.doesNotMatch(renderAppHtml(admin.getState(), admin.meta), /id="role-select"/)
  assert.equal(admin.setDebugMode(true).ok, true)
  assert.match(renderAppHtml(admin.getState(), admin.meta), /id="role-select"/)
  assert.equal(admin.openHostView('overview').ok, true)
  admin.openDrawer('overview-item', 'y')
  const out = renderAppHtml(admin.getState(), admin.meta)
  assert.match(out, /<option value="view:overview" selected>/)
  assert.match(out, /Overview in platform mode/)
  assert.match(out, /Item y/)
  assert.match(out, /mode platform/)
  assert.equal(admin.setRole('viewer').ok, true)
  assert.equal(admin.getState().hostView, null)
})

test('on the platform API a host view asked for before sign-in opens once the actor is known', async () => {
  const admin = apiRig(['institution-admin'])
  assert.equal(admin.openHostView('overview').code, 'PENDING')
  await admin.ready
  assert.equal(admin.getState().hostView, 'overview')
})
