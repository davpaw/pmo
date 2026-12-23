import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { registrarModule } from './index.js'

// Step 8.23.16: every registrar screen is named by a translated route label message, in English and Spanish.
// Policy studio is not shown: the registrar holds no Policy privilege (8.23.36).
const SPANISH = {
  inbox: 'Centro de mando',
  enrollment: 'Inscripción',
  questions: 'Diez preguntas',
  'record-corrections': 'Correcciones',
  'publication-gate': 'Puerta de publicación',
  'scenario-gate': 'Puerta de escenarios',
}

// The shared Policy studio route stays in the list but is limited to roles with the Policy privilege, so the registrar never sees it.
const shown = (route) => !route.roles || route.roles.includes('registrar')

test('every registrar route label is a message with the same key in en-US and es-US', () => {
  const store = createHost({ modules: [registrarModule] })
  const routes = store.meta.routes.registrar.filter(shown)
  assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(SPANISH).sort())
  for (const route of routes) {
    assert.equal(route.label.messageKey, `registrar.route.${route.id}`, route.id)
    assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], route.id)
    assert.equal(route.label.messages['es-US'], SPANISH[route.id], route.id)
    assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${route.id} is translated`)
  }
})

test('the rail names every registrar screen in the person\'s language', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = createHost({ modules: [registrarModule], preferences: { language, locale: language } })
    store.setRole('registrar')
    const out = renderAppHtml(store.getState(), store.meta)
    const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
    for (const route of store.meta.routes.registrar.filter(shown)) assert.ok(rail.includes(route.label.messages[language]), `${language} ${route.id}`)
  }
})
