import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule } from './index.js'

// Step 8.14.39: every campus screen is named by a translated route label message, in English and Spanish.
// The housing home label was already a message (campus.housing.home) before this step.
const SPANISH = {
  'housing-coordinator': { 'housing-home': 'Inicio', housing: 'Vivienda' },
  'dining-manager': { dining: 'Comedor' },
  'parking-manager': { parking: 'Estacionamiento' },
  'safety-responder': { safety: 'Seguridad' },
  'events-moderator': { announcements: 'Anuncios', events: 'Eventos', moderation: 'Publicaciones reportadas' },
  'student-affairs': { inbox: 'Decisiones', announcements: 'Anuncios', moderation: 'Publicaciones reportadas' },
}
const modules = [housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule]

test('every campus route label is a message with the same key in en-US and es-US', () => {
  const store = createHost({ modules })
  for (const [role, spanish] of Object.entries(SPANISH)) {
    const routes = store.meta.routes[role]
    assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(spanish).sort(), role)
    for (const route of routes) {
      const key = route.id === 'housing-home' ? 'campus.housing.home' : `campus.route.${route.id}`
      assert.equal(route.label.messageKey, key, `${role} ${route.id}`)
      assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], `${role} ${route.id}`)
      assert.equal(route.label.messages['es-US'], spanish[route.id], `${role} ${route.id}`)
      assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${role} ${route.id} is translated`)
    }
  }
})

test('the rail names every campus screen in the person\'s language', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = createHost({ modules, preferences: { language, locale: language } })
    for (const role of Object.keys(SPANISH)) {
      store.setRole(role)
      const out = renderAppHtml(store.getState(), store.meta)
      const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
      for (const route of store.meta.routes[role]) assert.ok(rail.includes(route.label.messages[language]), `${language} ${role} ${route.id}`)
    }
  }
})
