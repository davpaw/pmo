import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { policyModule } from './index.js'

// Step 8.20.13: every policy screen is named by a translated route label message, in English and Spanish.
const SPANISH = {
  'policy-home': 'Inicio', studio: 'Resumen', 'policy-library': 'Biblioteca de políticas', 'policy-drafts': 'Mis borradores',
  'policy-simulation': 'Laboratorio de simulación', 'policy-findings': 'Hallazgos', 'policy-review': 'Cola de revisión', 'policy-history': 'Historial',
}
const build = (preferences) => createHost({ modules: [policyModule], ...(preferences ? { preferences } : {}) })

test('every policy route label is a message with the same key in en-US and es-US', () => {
  const routes = build().meta.routes.policy
  assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(SPANISH).sort())
  for (const route of routes) {
    assert.ok(route.label.messageKey, route.id)
    assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], route.id)
    assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${route.id} is translated`)
    assert.equal(route.label.messages['es-US'], SPANISH[route.id], route.id)
  }
})

test("the rail names every policy screen in the person's language", () => {
  for (const language of ['en-US', 'es-US']) {
    const store = build({ language, locale: language })
    const out = renderAppHtml(store.getState(), store.meta)
    const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
    for (const route of store.meta.routes.policy) assert.ok(rail.includes(route.label.messages[language]), `${language} ${route.id}`)
  }
})
