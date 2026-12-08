import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { createComplianceService } from '@highered/compliance'
import { toHtml } from '@highered/shared-ui'
import { operationsModule } from './index.js'
import { renderComplianceOverview } from './compliance-overview.js'

// Step 8.19.2: the aggregate compliance overview is a labelled demo fixture, never a platform read.

const clock = () => new Date('2026-10-18T14:00:00Z')
const page = (store) => renderAppHtml(store.getState(), store.meta)
const render = (state) => toHtml(renderComplianceOverview(state))

test('the overview is a labelled demo section of the local Operations screen, with synthetic totals', () => {
  const store = createHost({ modules: [operationsModule], clock })
  assert.deepEqual(store.meta.routes.admin.map((route) => route.id), ['ops', 'studio'], 'no new route is registered')
  const out = page(store)
  assert.match(out, /data-compliance-demo/)
  assert.match(out, /Demo data\. These are synthetic figures/)
  assert.match(out, /FERPA training/)
})

test('a configured platform serves Operations from the server and never shows or falls back to the fixture', async () => {
  const reads = []
  const store = createHost({ modules: [operationsModule], platform: { url: 'https://college.example', fetchImpl: async (url) => {
    const path = new URL(url).pathname; reads.push(path)
    if (path.endsWith('session')) return { status: 200, json: async () => ({ actor: { id: 'ops-1', roles: ['operations-manager'] } }) }
    return { status: 500, json: async () => ({ error: { code: 'SERVER_ERROR' } }) }
  } } })
  await store.ready
  for (const route of ['ops', 'studio']) {
    store.navigate(route)
    const out = page(store)
    assert.doesNotMatch(out, /data-compliance-demo|FERPA training|Demo data/, route)
  }
  assert.ok(!reads.some((path) => /compliance/.test(path)), 'no compliance read is made')
})

test('only the supported simulated role sees the overview; any other simulated role is refused', () => {
  const ok = render({ role: 'admin', preferences: { locale: 'en-US' } })
  assert.match(ok, /Obligations/)
  for (const role of ['student', 'advisor', 'registrar']) {
    const refused = render({ role, preferences: { locale: 'en-US' } })
    assert.match(refused, /for compliance oversight roles/, role)
    assert.doesNotMatch(refused, /FERPA training/, role)
  }
})

test('only aggregate rows are rendered: no staff identifier or staff name appears', () => {
  const service = createComplianceService()
  const out = render({ role: 'admin', preferences: { locale: 'en-US' } })
  const ids = [...new Set(service.tables.attestations.map((row) => row.staffId))]
  assert.ok(ids.length > 0)
  for (const id of ids) assert.ok(!out.includes(id), `${id} must not appear`)
  const names = service.tables.staff.flatMap((person) => [person.name, person.displayName, person.firstName, person.lastName]).filter((name) => typeof name === 'string' && name.length > 2)
  for (const name of names) assert.ok(!out.includes(name), `${name} must not appear`)
})

test('numbers, dates and words follow the locale of the person, and each due state carries a text label', () => {
  const en = render({ role: 'admin', preferences: { locale: 'en-US' } })
  const es = render({ role: 'admin', preferences: { locale: 'es-US' } })
  assert.match(en, /Compliance overview/); assert.match(es, /Resumen de cumplimiento/)
  assert.match(en, /Oct 19, 2026/); assert.match(es, /19 oct 2026/)
  assert.match(en, />Due soon</); assert.match(es, />Por vencer</)
  assert.match(en, /<h3>FERPA training<\/h3>/)
})
