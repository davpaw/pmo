import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { registrarSchedulerModule, schedulerModule } from './index.js'

// Step 8.77.3: the scheduling and registrar scenario screens use the demo's rail layout: demo bar, rail, ask box, then the screen.
const clock = () => new Date('2026-10-18T14:00:00Z')

test('the scheduler and registrar scenario modules opt into the rail layout', () => {
  const store = createHost({ modules: [schedulerModule, registrarSchedulerModule], clock })
  assert.equal(store.meta.headerLayouts.scheduler, 'rail')
  assert.equal(store.meta.headerLayouts.registrar, 'rail')
})

test('every screen of both roles renders inside the rail with the ask box as the main entry', () => {
  const store = createHost({ modules: [schedulerModule, registrarSchedulerModule], clock })
  for (const role of ['scheduler', 'registrar']) {
    assert.equal(store.setRole(role).ok, true)
    for (const route of store.meta.routes[role]) {
      store.navigate(route.id)
      const out = renderAppHtml(store.getState(), store.meta)
      assert.match(out, /class="ds-shell"/, `${role}/${route.id}`)
      assert.match(out, /class="ds-demo-bar"/, `${role}/${route.id}`)
      const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
      // 8.2.20: the ask box moved from the rail to the top of the main column, so the rail holds none and the main column opens with it.
      assert.ok(!rail.slice(0, rail.indexOf('</aside>')).includes('class="ds-ask"'), `${role}/${route.id}: the rail holds no ask box`)
      assert.match(out.slice(out.indexOf('<main class="ds-main"')), /^<main[^>]*>\s*<div class="ask-first"[^>]*>\s*<div class="ask-first__box">\s*<form class="ds-ask"/, `${role}/${route.id}: the ask box opens the main column`)
      assert.match(out, /class="topbar compact-topbar"/, `${role}/${route.id}: the compact header stays for narrow screens`)
    }
  }
})
