import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { recruitingModule, enrollmentManagerModule, talentLeadModule } from './index.js'

// Step 8.77.13: the recruiting screens use the demo's rail layout with the ask box as the main entry.
const clock = () => new Date('2026-10-18T14:00:00Z')

test('every role opts into the rail layout and every screen renders in it', () => {
  const store = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], clock })
  for (const role of ["recruiter", "enrollment-manager", "talent-lead"]) {
    assert.equal(store.meta.headerLayouts[role], 'rail', role)
    assert.equal(store.setRole(role).ok, true, role)
    for (const route of store.meta.routes[role]) {
      store.navigate(route.id)
      const out = renderAppHtml(store.getState(), store.meta)
      assert.match(out, /class="ds-shell"/, `${role}/${route.id}`)
      assert.match(out, /class="ds-demo-bar"/, `${role}/${route.id}`)
      const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
      assert.ok(rail.indexOf('class="ds-ask"') > 0 && rail.indexOf('class="ds-ask"') < rail.indexOf('data-route'), `${role}/${route.id}: the ask box comes before the routes`)
      assert.match(out, /class="topbar compact-topbar"/, `${role}/${route.id}: the compact header stays for narrow screens`)
    }
  }
})
