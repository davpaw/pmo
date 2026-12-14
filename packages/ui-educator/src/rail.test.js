import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { educatorModule } from './index.js'

// Step 8.81.2: the educator screens use the demo's rail layout with the ask box as the main entry.
const clock = () => new Date('2026-10-18T14:00:00Z')

test('the educator opts into the rail layout and every route renders in it with the ask box first', () => {
  const store = createHost({ modules: [educatorModule], clock })
  assert.equal(store.meta.headerLayouts.educator, 'rail')
  assert.equal(store.setRole('educator').ok, true)
  assert.deepEqual(store.meta.routes.educator.map((route) => route.id), ['classes', 'gradebook', 'grade-intake', 'grade-history', 'class-setup'])
  for (const route of store.meta.routes.educator) {
    store.navigate(route.id)
    const out = renderAppHtml(store.getState(), store.meta)
    assert.match(out, /class="ds-shell"/, route.id)
    assert.match(out, /class="ds-demo-bar"/, route.id)
    const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
    assert.ok(rail.indexOf('class="ds-ask"') > 0 && rail.indexOf('class="ds-ask"') < rail.indexOf('data-route'), `${route.id}: the ask box comes before the routes`)
    assert.match(out, /class="topbar compact-topbar"/, `${route.id}: the compact header stays for narrow screens`)
  }
})
