import assert from 'node:assert/strict'
import test from 'node:test'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderApp } from './index.js'
import { routeAllowed, routesFor } from './route-access.js'

// Step 8.23.36: a route a signed-in person has no platform role for is not shown, not reachable and not offered as an ask.
const response = (body, status = 200) => ({ status, json: async () => body })
const GATED = ['policy-author', 'auditor']
const mod = () => ({
  id: 'conn', role: { id: 'viewer', landing: 'home', label: 'Viewer', person: 'Pat', title: 'Viewer' },
  routes: [{ id: 'home', label: 'Home' }, { id: 'studio', label: 'Policy studio', roles: GATED }, { id: 'money', label: 'Money' }],
  asks: [{ id: 'policy', kind: 'answer', route: 'studio', title: 'Policy drafts', example: 'Show policy drafts' }, { id: 'money', kind: 'answer', route: 'money', title: 'Money', example: 'Show money' }],
  state: () => { throw Error('no seeds') },
  platform: { roles: ['reader', 'auditor'], routes: { home: [{ id: 'records', label: 'your records', path: '/v1/records' }], studio: [{ id: 'policies', label: 'policies', path: '/v1/platform/policies' }], money: [] } },
})
const rig = async (actor = { id: 'person-a', roles: ['reader'] }) => {
  const store = createHost({ modules: [mod()], platform: { url: 'https://college.example', fetchImpl: async url => {
    const u = new URL(url)
    if (u.pathname.endsWith('session')) return actor ? response({ actor }) : response({ error: { code: 'UNAUTHENTICATED' } }, 401)
    return response({ data: { rows: [] } })
  } } })
  await store.ready
  return store
}
const page = store => toHtml(renderApp(store.getState(), store.meta, '', {}))
const railOf = out => out.slice(out.indexOf('<aside class="ds-rail"'), out.indexOf('</aside>', out.indexOf('<aside class="ds-rail"')))

test('a route is allowed when it lists no roles, when nobody is signed in, or when one of the person’s roles is listed', () => {
  const route = { id: 'studio', roles: GATED }
  assert.equal(routeAllowed({ id: 'home' }, { roles: ['reader'] }), true)
  assert.equal(routeAllowed({ id: 'home', roles: [] }, { roles: ['reader'] }), true)
  assert.equal(routeAllowed(route, null), true, 'the standalone demonstration has no sign-in')
  assert.equal(routeAllowed(route, { roles: ['reader'] }), false)
  assert.equal(routeAllowed(route, { roles: ['reader', 'auditor'] }), true)
  assert.equal(routeAllowed(route, { id: 'x' }), false, 'an actor with no roles holds none of them')
  assert.deepEqual(routesFor([{ id: 'home' }, route], { roles: ['reader'] }).map((item) => item.id), ['home'])
})

test('the rail leaves out a route the person has no role for, and keeps it for a person who has one', async () => {
  const without = railOf(page(await rig()))
  assert.doesNotMatch(without, /data-route="studio"/); assert.match(without, /data-route="home"/); assert.match(without, /data-route="money"/)
  assert.match(railOf(page(await rig({ id: 'person-b', roles: ['reader', 'auditor'] }))), /data-route="studio"/)
})

test('navigating to a route the person may not use is refused as an unknown route, and one they may use opens', async () => {
  const store = await rig()
  assert.deepEqual(store.navigate('studio'), { ok: false, code: 'UNKNOWN_ROUTE' })
  assert.equal(store.getState().route, 'home')
  assert.equal(store.navigate('money').ok, true)
  const allowed = await rig({ id: 'person-b', roles: ['reader', 'auditor'] })
  assert.equal(allowed.navigate('studio').ok, true); assert.equal(allowed.getState().route, 'studio')
})

test('an ask that leads to a route the person may not use is not offered', async () => {
  const hidden = await rig()
  const { asksFor } = await import('./asks.js')
  const first = asksFor(hidden.getState(), hidden.meta)
  assert.deepEqual(first.asks.map((ask) => ask.id), ['money']); assert.deepEqual(first.withheld, [{ id: 'policy', reason: 'denied' }])
  const shown = await rig({ id: 'person-b', roles: ['reader', 'auditor'] })
  assert.deepEqual(asksFor(shown.getState(), shown.meta).asks.map((ask) => ask.id), ['policy', 'money'])
})

test('a person who loses the role while on its route is moved to the landing route before anything is read', async () => {
  let actor = { id: 'person-b', roles: ['reader', 'auditor'] }
  const reads = []
  const store = createHost({ modules: [mod()], platform: { url: 'https://college.example', fetchImpl: async url => {
    const u = new URL(url)
    if (u.pathname.endsWith('session')) return response({ actor })
    reads.push(u.pathname)
    return response({ data: { rows: [] } })
  } } })
  await store.ready
  assert.equal(store.navigate('studio').ok, true)
  await store.load()
  assert.equal(store.getState().route, 'studio')
  actor = { id: 'person-b', roles: ['reader'] }
  reads.length = 0
  await store.refresh()
  assert.equal(store.getState().route, 'home')
  assert.equal(reads.includes('/v1/platform/policies'), false, 'the refused route was not read')
  assert.doesNotMatch(railOf(page(store)), /data-route="studio"/)
})
