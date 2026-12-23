import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { curriculumLeadModule, committeeModule, deanModule } from './index.js'

// Step 8.21.22: every programs screen is named by a translated route label message, in English and Spanish.
const SPANISH = {
  'curriculum-lead': { revisions: 'Revisiones', impact: 'Impacto', 'program-reviews': 'Revisiones de programa', rules: 'Reglas de revisión' },
  'curriculum-committee': { inbox: 'Decisiones', rules: 'Reglas de revisión' },
  dean: { inbox: 'Decisiones', rules: 'Reglas de revisión' },
}
// A shared Policy studio route is limited to roles with the Policy privilege.
const shown = (role) => (route) => !route.roles || route.roles.includes(role)
const build = (preferences) => createHost({ modules: [curriculumLeadModule, committeeModule, deanModule], ...(preferences ? { preferences } : {}) })

test('every programs route label is a message with the same key in en-US and es-US', () => {
  const store = build()
  for (const role of Object.keys(SPANISH)) {
    const routes = store.meta.routes[role].filter(shown(role))
    assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(SPANISH[role]).sort(), role)
    for (const route of routes) {
      assert.ok(route.label.messageKey, `${role} ${route.id}`)
      assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], `${role} ${route.id}`)
      assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${role} ${route.id} is translated`)
      assert.equal(route.label.messages['es-US'], SPANISH[role][route.id], `${role} ${route.id}`)
    }
  }
})

test("the rail names every programs screen in the person's language", () => {
  for (const role of Object.keys(SPANISH)) {
    for (const language of ['en-US', 'es-US']) {
      const store = build({ language, locale: language })
      store.setRole(role)
      const out = renderAppHtml(store.getState(), store.meta)
      const rail = out.slice(out.indexOf('<aside class="ds-rail"'))
      for (const route of store.meta.routes[role].filter(shown(role))) assert.ok(rail.includes(route.label.messages[language]), `${role} ${language} ${route.id}`)
    }
  }
})
