import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, defineModule, mobileCards, renderApp, routeLabel } from '@highered/ui-kernel'
import { advisorModule } from './index.js'

// Step 8.10.12: the advisor declares no mobile cards (G-037). Its one screen is its landing screen, and the shared mobile shell
// shows only on the landing screen, so a card that opens "Decisions" would replace the screen it opens and the advisor could
// not decide on a phone. A card needs a second route first (see the step notes).
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (module = advisorModule) => createHost({ modules: [module], clock, preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
const narrow = (store) => toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))

test('the advisor declares no mobile cards and has one screen, which is also its landing screen', () => {
  assert.equal(advisorModule.mobile, undefined)
  assert.deepEqual(advisorModule.routes.map((route) => route.id), ['inbox', 'browse', 'compare'])
  assert.equal(advisorModule.role.landing, 'inbox')
  assert.equal(host().meta.mobile.advisor.declared, null)
})

test('on a narrow screen the advisor keeps the Decisions screen with the compact header, not the mobile shell', () => {
  const out = narrow(host())
  assert.doesNotMatch(out, /ds-mobile/)
  assert.equal((out.match(/<h1[ >]/g) || []).length, 1)
  assert.match(out, /id="queue-title"/)
  assert.match(out, /compact-topbar/)
})

test('why: a card over the landing screen would replace the only screen it opens', () => {
  const withCard = defineModule({ ...advisorModule, mobile: { cards: [{ id: 'waiting', route: 'inbox', title: routeLabel('mobile.waiting', { 'en-US': 'Needs your decision' }), summary: 'Demonstration', questions: ['What needs my decision?'] }] } })
  const store = host(withCard)
  assert.equal(mobileCards(store.getState(), store.meta).cards.length, 1)
  const out = narrow(store)
  assert.match(out, /ds-mobile/)
  assert.doesNotMatch(out, /id="queue-title"/, 'the Decisions screen is not reachable from the shell')
})
