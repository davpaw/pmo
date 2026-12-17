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
    // 8.2.20: the ask box moved from the rail to the top of the main column, so the rail holds none and the main column opens with it.
    assert.ok(!rail.slice(0, rail.indexOf('</aside>')).includes('class="ds-ask"'), `${route.id}: the rail holds no ask box`)
    assert.match(out.slice(out.indexOf('<main class="ds-main"')), /^<main[^>]*>\s*<div class="ask-first"[^>]*>\s*<div class="ask-first__box">\s*<form class="ds-ask"/, `${route.id}: the ask box opens the main column`)
    assert.match(out, /class="topbar compact-topbar"/, `${route.id}: the compact header stays for narrow screens`)
  }
})
