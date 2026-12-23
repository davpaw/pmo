import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { admissionsModule } from './index.js'

// Step 8.9.19: every admissions screen is named by a translated route label message, in English and Spanish.
const SPANISH = { applications: 'Solicitudes' }
const routesOf = (store) => store.meta.routes.admissions

test('every admissions route label is a message with the same key in en-US and es-US', () => {
  const routes = routesOf(createHost({ modules: [admissionsModule] }))
  assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(SPANISH).sort())
  for (const route of routes) {
    assert.equal(route.label.messageKey, `admissions.route.${route.id}`, route.id)
    assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], route.id)
    assert.equal(route.label.messages['es-US'], SPANISH[route.id], route.id)
    assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${route.id} is translated`)
  }
})

test('the rail names every admissions screen in the person\'s language', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = createHost({ modules: [admissionsModule], preferences: { language, locale: language } })
    store.setRole('admissions')
    const out = renderAppHtml(store.getState(), store.meta)
    const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
    for (const route of routesOf(store)) assert.ok(rail.includes(route.label.messages[language]), `${language} ${route.id}`)
  }
})
