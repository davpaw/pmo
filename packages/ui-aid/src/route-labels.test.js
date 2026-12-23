import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { aidModule } from './index.js'

// Step 8.11.16: every aid screen is named by a translated route label message, in English and Spanish.
const SPANISH = { aid: { aid: 'Paquetes de ayuda', 'aid-appeals': 'Apelaciones' } }

test('every aid route label is a message with the same key in en-US and es-US', () => {
  const store = createHost({ modules: [aidModule] })
  for (const [role, spanish] of Object.entries(SPANISH)) {
    const routes = store.meta.routes[role]
    assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(spanish).sort(), role)
    for (const route of routes) {
      assert.equal(route.label.messageKey, `aid.route.${route.id}`, `${role} ${route.id}`)
      assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], `${role} ${route.id}`)
      assert.equal(route.label.messages['es-US'], spanish[route.id], `${role} ${route.id}`)
      assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${role} ${route.id} is translated`)
    }
  }
})

test('the rail names every aid screen in the person\'s language', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = createHost({ modules: [aidModule], preferences: { language, locale: language } })
    for (const role of Object.keys(SPANISH)) {
      store.setRole(role)
      const out = renderAppHtml(store.getState(), store.meta)
      const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
      for (const route of store.meta.routes[role]) assert.ok(rail.includes(route.label.messages[language]), `${language} ${role} ${route.id}`)
    }
  }
})
