import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'

// Step 8.27.27: the student desktop view uses the rail layout; the home keeps the demo order of eyebrow, title, ask and queue.
const clock = () => new Date('2026-12-10T15:00:00Z')
const host = (language = 'en-US') => createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'America/New_York' } })

test('the student module opts into the rail layout and every screen renders in it, with the compact header kept for narrow screens', () => {
  const store = host()
  assert.equal(store.meta.headerLayouts.student, 'rail')
  for (const route of store.meta.routes.student) {
    store.navigate(route.id)
    const out = renderAppHtml(store.getState(), store.meta)
    assert.match(out, /class="ds-shell"/, route.id)
    assert.match(out, /<aside class="ds-rail"/, route.id)
    assert.match(out, /class="ds-ask" data-form="ask"/, route.id)
    assert.match(out, /class="topbar compact-topbar"/, route.id)
    assert.equal((out.match(/id="main"/g) ?? []).length, 1, route.id)
    const ids = [...out.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])
    assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [], `${route.id}: repeated ids`)
  }
})

test('the home follows the demo structure: eyebrow, title, then the questions, then the queue of requests', () => {
  const out = renderAppHtml(host().getState(), host().meta)
  const at = (pattern) => out.search(pattern)
  assert.ok(at(/class="eyebrow">Your next move/) > 0)
  assert.ok(at(/class="eyebrow"/) < at(/<h1 id="next-title"/), 'eyebrow before title')
  assert.ok(at(/<h1 id="next-title"/) < at(/home-card-requests/), 'title before the queue')
  assert.doesNotMatch(out, /id="q-title"/, 'the questions are the role asks and boxes now (8.2.38)')
  assert.equal((out.match(/<h1/g) ?? []).length, 1)
})

test('the home eyebrow and the why button are in the student language', () => {
  const out = renderAppHtml(host('es-US').getState(), host('es-US').meta)
  assert.match(out, /class="eyebrow">Su próximo paso/); assert.match(out, /¿Por qué esto primero\?/)
  assert.doesNotMatch(out, /Your next move|Why this first/)
})
