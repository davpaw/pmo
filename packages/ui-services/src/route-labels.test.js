import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule } from './index.js'

// Step 8.26.26: every services screen is named by a translated route label message, in English and Spanish.
const SPANISH = {
  'support-coach': { caseload: 'Casos', routing: 'Asignación de casos' },
  'id-office': { credentials: 'Credenciales', production: 'Producción de tarjetas' },
  'department-admin': { access: 'Acceso', inbox: 'Decisiones', separation: 'Separación de funciones', reviews: 'Calendario de revisiones' },
  'access-admin': { inbox: 'Decisiones', access: 'Acceso', separation: 'Separación de funciones', reviews: 'Calendario de revisiones' },
}
const modules = [supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule]

test('every services route label is a message with the same key in en-US and es-US', () => {
  const store = createHost({ modules })
  for (const [role, spanish] of Object.entries(SPANISH)) {
    const routes = store.meta.routes[role]
    assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(spanish).sort(), role)
    for (const route of routes) {
      assert.equal(route.label.messageKey, `services.route.${route.id}`, `${role} ${route.id}`)
      assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], `${role} ${route.id}`)
      assert.equal(route.label.messages['es-US'], spanish[route.id], `${role} ${route.id}`)
      assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${role} ${route.id} is translated`)
    }
  }
})

test('the rail names every services screen in the person\'s language', () => {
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
