import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, defineModule, mobileCards, renderApp, routeLabel } from '@highered/ui-kernel'
import { policyModule } from './index.js'

// Step 8.20.12: the policy role declares no mobile cards (G-037). Its landing screen is the Overview (studio) and it has no
// separate home route, so the shared mobile shell, which shows only on the landing screen, would replace the Overview on a
// phone and no card could open it. A card needs a home route first (see the step notes).
const host = (module = policyModule) => createHost({ modules: [module], preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
const narrow = (store) => toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))

test('the policy role declares no mobile cards and its landing screen is the Overview', () => {
  assert.equal(policyModule.mobile, undefined)
  assert.equal(policyModule.role.landing, 'studio')
  assert.ok(policyModule.routes.some((route) => route.id === 'studio'))
  assert.equal(host().meta.mobile.policy.declared, null)
})

test('on a narrow screen the policy role keeps the Overview with the compact header, not the mobile shell', () => {
  const out = narrow(host())
  assert.doesNotMatch(out, /ds-mobile/)
  assert.doesNotMatch(out, /mobile-card/)
  assert.equal((out.match(/<h1[ >]/g) || []).length, 1)
  assert.match(out, /compact-topbar/)
})

test('why: cards over the landing screen would replace the Overview, which none of them can open', () => {
  const card = (id, route) => ({ id, route, title: routeLabel(`mobile.${id}`, { 'en-US': id }), summary: 'Demonstration', questions: ['What needs me?'] })
  const withCards = defineModule({ ...policyModule, mobile: { cards: [card('overview', 'studio'), card('drafts', 'policy-drafts')] } })
  const store = host(withCards)
  assert.equal(mobileCards(store.getState(), store.meta).cards.length, 2)
  const out = narrow(store)
  assert.match(out, /ds-mobile/)
  assert.doesNotMatch(out, /Policy assurance overview|data-form="policy-assurance-reassess"/)
  assert.doesNotMatch(out, /data-form="propose-draft"/, 'the Overview screen is not drawn inside the shell')
  assert.match(out, /data-action="navigate" data-route="studio"/, 'the Overview card opens the screen the shell replaces')
})
