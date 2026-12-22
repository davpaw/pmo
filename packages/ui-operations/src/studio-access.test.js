import assert from 'node:assert/strict'
import test from 'node:test'
import { toHtml } from '@highered/shared-ui'
import { asksFor, createHost, renderApp } from '@highered/ui-kernel'
import { POLICY_STUDIO_ROLES } from '@highered/ui-governance'
import { operationsModule } from './index.js'

// Step 8.19.9: an operations person who holds none of the four policy roles is not shown Policy studio; a holder of any of them is.
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = async (roles) => {
  const store = createHost({ modules: [operationsModule], platform: { url: 'https://college.example', fetchImpl: async url => {
    const u = new URL(url)
    if (u.pathname.endsWith('session')) return response({ actor: { id: 'person-1', roles } })
    return response({ data: { rows: [] } })
  } } })
  await store.ready
  return store
}
const railOf = (store) => { const out = toHtml(renderApp(store.getState(), store.meta, '', {})); return out.slice(out.indexOf('<aside class="ds-rail"'), out.indexOf('</aside>', out.indexOf('<aside class="ds-rail"'))) }

test('the operations module uses the one shared role list', () => {
  assert.deepEqual([...POLICY_STUDIO_ROLES], ['policy-author', 'policy-reviewer', 'auditor', 'institution-admin'])
  assert.deepEqual(operationsModule.routes.find((route) => route.id === 'studio').roles, [...POLICY_STUDIO_ROLES])
  assert.equal(operationsModule.routes.find((route) => route.id === 'ops').roles, undefined)
})

test('an operations manager with no policy role sees no Policy studio, navigating is refused, no ask leads there', async () => {
  const store = await rig(['operations-manager'])
  const rail = railOf(store)
  assert.doesNotMatch(rail, /data-route="studio"/); assert.doesNotMatch(rail, /Policy studio/)
  assert.match(rail, /data-route="ops"/)
  assert.deepEqual(store.navigate('studio'), { ok: false, code: 'UNKNOWN_ROUTE' })
  assert.equal(asksFor(store.getState(), store.meta).asks.some((ask) => ask.route === 'studio'), false)
})

for (const role of ['policy-author', 'policy-reviewer', 'auditor', 'institution-admin']) {
  test(`a person holding ${role} still gets Policy studio, and the health route stays`, async () => {
    const store = await rig(['operations-manager', role])
    const rail = railOf(store)
    assert.match(rail, /data-route="studio"/); assert.match(rail, /data-route="ops"/)
    assert.equal(store.navigate('studio').ok, true)
  })
}

test('with nobody signed in the standalone demonstration keeps every route', () => {
  const store = createHost({ modules: [operationsModule] })
  assert.match(railOf(store), /data-route="studio"/)
})
