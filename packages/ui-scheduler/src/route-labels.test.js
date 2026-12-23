import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { schedulerModule, registrarSchedulerModule } from './index.js'

// Step 8.25.13: every scheduler screen is named by a translated route label message, in English and Spanish.
const SPANISH = {
  scheduler: { 'scheduler-home': null, scenario: 'Escenario', inbox: 'Decisiones', 'scenario-gate': 'Puerta de escenarios' },
  registrar: { inbox: 'Decisiones', 'scenario-gate': 'Puerta de escenarios' },
}
// A shared Policy studio route is limited to roles with the Policy privilege.
const shown = (role) => (route) => !route.roles || route.roles.includes(role)
const build = (modules, preferences) => createHost({ modules, ...(preferences ? { preferences } : {}) })

test('every scheduler route label is a message with the same key in en-US and es-US', () => {
  const store = build([schedulerModule, registrarSchedulerModule])
  for (const role of ['scheduler', 'registrar']) {
    const routes = store.meta.routes[role].filter(shown(role))
    assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(SPANISH[role]).sort(), role)
    for (const route of routes) {
      assert.ok(route.label.messageKey, `${role} ${route.id}`)
      assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], `${role} ${route.id}`)
      assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${role} ${route.id} is translated`)
      if (SPANISH[role][route.id]) assert.equal(route.label.messages['es-US'], SPANISH[role][route.id], `${role} ${route.id}`)
    }
  }
})

test('the rail names every scheduler screen in the person\'s language', () => {
  for (const [role, modules] of [['scheduler', [schedulerModule]], ['registrar', [registrarSchedulerModule]]]) {
    for (const language of ['en-US', 'es-US']) {
      const store = build(modules, { language, locale: language })
      store.setRole(role)
      const out = renderAppHtml(store.getState(), store.meta)
      const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
      for (const route of store.meta.routes[role].filter(shown(role))) assert.ok(rail.includes(route.label.messages[language]), `${role} ${language} ${route.id}`)
    }
  }
})
