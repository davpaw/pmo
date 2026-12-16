import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, defineModule, mobileCards, renderApp, routeLabel } from '@highered/ui-kernel'
import { admissionsModule } from './index.js'

// Step 8.9.18: the admissions role declares no mobile cards (G-037). Its one screen, Applications, is also its landing screen, and the
// shared mobile shell shows only on the landing screen, so a card that opens Applications would replace the screen it opens and
// admissions staff could not review or decide on a phone. A card needs a second route first (see the step notes).
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (module = admissionsModule) => createHost({ modules: [module], clock, preferences: { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' } })
const narrow = (store) => toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))

test('admissions declares no mobile cards and has one screen, which is also its landing screen', () => {
  assert.equal(admissionsModule.mobile, undefined)
  assert.deepEqual(admissionsModule.routes.map((route) => route.id), ['applications'])
  assert.equal(admissionsModule.role.landing, 'applications')
  assert.equal(host().meta.mobile.admissions.declared, null)
})

test('on a narrow screen admissions keeps the Applications screen, not the mobile shell', () => {
  const out = narrow(host())
  assert.doesNotMatch(out, /ds-mobile/)
  assert.equal((out.match(/<h1[ >]/g) || []).length, 1)
  assert.match(out, /select-application/)
})

test('why: a card over the landing screen would replace the only screen it opens', () => {
  const withCard = defineModule({ ...admissionsModule, mobile: { cards: [{ id: 'ready', route: 'applications', title: routeLabel('mobile.ready', { 'en-US': 'Ready to decide' }), summary: 'Demonstration', questions: ['Show applications to review'] }] } })
  const store = host(withCard)
  assert.equal(mobileCards(store.getState(), store.meta).cards.length, 1)
  const out = narrow(store)
  assert.match(out, /ds-mobile/)
  assert.doesNotMatch(out, /select-application/, 'the Applications screen is not reachable from the shell')
})
