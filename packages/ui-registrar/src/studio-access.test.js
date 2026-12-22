import assert from 'node:assert/strict'
import test from 'node:test'
import { toHtml } from '@highered/shared-ui'
import { asksFor, createHost, renderApp } from '@highered/ui-kernel'
import { POLICY_STUDIO_ROLES, registrarModule } from './index.js'

// Step 8.23.36: the registrar holds no policy role, so a connected registrar is not shown Policy studio, and no ask leads to it.
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = async (roles) => {
  const store = createHost({ modules: [registrarModule], platform: { url: 'https://college.example', fetchImpl: async url => {
    const u = new URL(url)
    if (u.pathname.endsWith('session')) return response({ actor: { id: 'person-1', roles } })
    return response({ data: { rows: [] } })
  } } })
  await store.ready
  return store
}
const railOf = (store) => { const out = toHtml(renderApp(store.getState(), store.meta, '', {})); return out.slice(out.indexOf('<aside class="ds-rail"'), out.indexOf('</aside>', out.indexOf('<aside class="ds-rail"'))) }

test('the policy studio is for the four roles the platform serves the policy routes to', () => {
  assert.deepEqual([...POLICY_STUDIO_ROLES], ['policy-author', 'policy-reviewer', 'auditor', 'institution-admin'])
  assert.deepEqual(registrarModule.routes.find((route) => route.id === 'studio').roles, [...POLICY_STUDIO_ROLES])
})

test('a connected registrar’s rail has no Policy studio, and the other registrar routes are all there', async () => {
  const rail = railOf(await rig(['registrar']))
  assert.doesNotMatch(rail, /data-route="studio"/); assert.doesNotMatch(rail, /Policy studio/)
  for (const route of ['inbox', 'enrollment', 'questions', 'record-corrections', 'publication-gate', 'scenario-gate']) assert.match(rail, new RegExp(`data-route="${route}"`), route)
})

test('navigating to the studio is refused for the registrar, and no ask leads to it', async () => {
  const store = await rig(['registrar'])
  assert.deepEqual(store.navigate('studio'), { ok: false, code: 'UNKNOWN_ROUTE' })
  const { asks, withheld } = asksFor(store.getState(), store.meta)
  assert.equal(asks.some((ask) => ask.route === 'studio'), false)
  assert.equal(withheld.some((item) => item.id === 'policy'), true)
})

test('a person who also holds a policy role still gets the route', async () => {
  const store = await rig(['registrar', 'policy-reviewer'])
  assert.match(railOf(store), /data-route="studio"/)
  assert.equal(store.navigate('studio').ok, true)
})
