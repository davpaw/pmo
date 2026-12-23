import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { policyModule } from './index.js'
import { POLICY_HOME_MESSAGES } from './policy-home.js'

const page = store => renderAppHtml(store.getState(), store.meta)

test('policy Home is the landing route beside the Overview and opens it on a wide screen; its cards are declared in policy-mobile.js', () => {
  const store = createHost({ modules: [policyModule] })
  assert.equal(store.getState().route, 'policy-home')
  assert.deepEqual(store.meta.routes.policy.map(route => route.id), ['policy-home', 'studio', 'policy-library', 'policy-drafts', 'policy-simulation', 'policy-findings', 'policy-review', 'policy-history'])
  assert.equal(policyModule.mobile.cards.length, 4)
  assert.equal((page(store).match(/<h1[\s>]/g) || []).length, 1)
  assert.match(page(store), /data-action="navigate" data-route="studio"[^>]*>Open Overview/)
  assert.doesNotMatch(page(store), /data-form="propose-draft"/)
  store.navigate('studio')
  assert.match(page(store), /data-action="policy-details"/)
  store.togglePolicyDetails('studio')
  assert.match(page(store), /data-form="propose-draft"/)
  store.navigate('policy-home')
  assert.match(page(store), /Open Overview/)
  assert.deepEqual(policyModule.grants, ['policy.author'])
  assert.deepEqual(policyModule.platform.routes['policy-home'].map(read => [read.path, read.quiet]), [['/v1/platform/policy-assurance', true], ['/v1/platform/policy-findings', true], ['/v1/platform/policies/drafts', true]])
})

test('Home messages follow the saved language with key and placeholder parity', () => {
  const en = POLICY_HOME_MESSAGES['en-US'], es = POLICY_HOME_MESSAGES['es-US']
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort())
  for (const key of Object.keys(en)) assert.deepEqual(en[key].match(/\{\w+\}/g), es[key].match(/\{\w+\}/g), key)
  const store = createHost({ modules: [policyModule], preferences: { language: 'es-US', locale: 'es-US', dir: 'rtl', textSize: 2 } })
  assert.match(page(store), /<h1[^>]*>Inicio<\/h1>/)
  assert.match(page(store), /Abrir Resumen/)
  const route = store.meta.routes.policy[0]
  assert.equal(route.label.messageKey, 'policy.home')
  assert.equal(route.label.messages['es-US'], 'Inicio')
})
