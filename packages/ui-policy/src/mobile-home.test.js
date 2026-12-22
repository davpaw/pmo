import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, defineModule, mobileCards, renderApp, routeLabel } from '@highered/ui-kernel'
import { policyModule } from './index.js'

// Steps 8.20.12 and 8.20.14: the policy role declares no mobile cards (G-037). Since 8.20.14 its landing route is a local Home
// beside the Overview (studio), so a later step can declare cards that open the Overview. Until then Home is a minimal entry.
const host = (module = policyModule) => createHost({ modules: [module], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
const narrow = (store) => toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))

test('the policy role declares no mobile cards and lands on Home, with the Overview one route away', () => {
  assert.equal(policyModule.mobile, undefined)
  assert.equal(policyModule.role.landing, 'policy-home')
  assert.ok(policyModule.routes.some((route) => route.id === 'studio'))
  assert.equal(host().meta.mobile.policy.declared, null)
})

test('on a narrow screen the policy role shows Home with the compact header, not the mobile shell, and Home opens the Overview', () => {
  const store = host()
  const out = narrow(store)
  assert.doesNotMatch(out, /ds-mobile/)
  assert.doesNotMatch(out, /mobile-card/)
  assert.equal((out.match(/<h1[ >]/g) || []).length, 1)
  assert.match(out, /compact-topbar/)
  assert.match(out, /data-action="navigate" data-route="studio"[^>]*>Open Overview/)
  assert.equal(store.navigate('studio').ok, true)
  assert.match(narrow(store), /data-form="propose-draft"/)
})

test('cards over Home no longer hide the Overview: it stays reachable from a card', () => {
  const card = (id, route) => ({ id, route, title: routeLabel(`mobile.${id}`, { 'en-US': id }), summary: 'Demonstration', questions: ['What needs me?'] })
  const withCards = defineModule({ ...policyModule, mobile: { cards: [card('overview', 'studio'), card('drafts', 'policy-drafts')] } })
  const store = host(withCards)
  assert.equal(mobileCards(store.getState(), store.meta).cards.length, 2)
  const out = narrow(store)
  assert.match(out, /ds-mobile/)
  assert.doesNotMatch(out, /data-form="propose-draft"/, 'Home, not the Overview, is replaced by the shell')
  assert.match(out, /data-action="navigate" data-route="studio"/, 'the Overview card opens the Overview')
  assert.equal(store.navigate('studio').ok, true)
  assert.match(narrow(store), /data-form="propose-draft"/)
})
