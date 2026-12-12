import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { registrarModule } from './index.js'

// Step 8.77.3: the registrar screens use the demo's rail layout with the ask box as the main entry.
const clock = () => new Date('2026-10-18T14:00:00Z')

test('the registrar module opts into the rail layout and every screen renders in it', () => {
  const store = createHost({ modules: [registrarModule], clock })
  assert.equal(store.meta.headerLayouts.registrar, 'rail')
  for (const route of store.meta.routes.registrar) {
    store.navigate(route.id)
    const out = renderAppHtml(store.getState(), store.meta)
    assert.match(out, /class="ds-shell"/, route.id)
    assert.match(out, /class="ds-ask" data-form="ask"/, route.id)
    assert.match(out, /class="topbar compact-topbar"/, route.id)
  }
})
