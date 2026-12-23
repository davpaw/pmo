import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { accountsModule, aidReviewerModule, aidDirectorModule } from './index.js'

// Step 8.18.30: every money screen is named by a translated route label message, in English and Spanish.
const SPANISH = {
  'aid-reviewer': { eligibility: 'Elegibilidad', 'aid-exceptions': 'Excepciones', 'aid-disbursement': 'Desembolso', 'aid-multi-year': 'Ayuda por año', 'aid-terms': 'Plazo y renovación', 'impact-gate': 'Control de impacto' },
  'aid-director': { inbox: 'Decisiones', 'impact-gate': 'Control de impacto', eligibility: 'Elegibilidad', 'aid-terms': 'Plazo y renovación' },
  'student-accounts': { accounts: 'Cuentas', reconciliation: 'Conciliación', 'plan-check': 'Revisión del plan', 'plan-terms': 'Condiciones del plan' },
}
const modules = [accountsModule, aidReviewerModule, aidDirectorModule]

test('every money route label is a message with the same key in en-US and es-US', () => {
  const store = createHost({ modules })
  for (const [role, spanish] of Object.entries(SPANISH)) {
    const routes = store.meta.routes[role]
    assert.deepEqual(routes.map((route) => route.id).sort(), Object.keys(spanish).sort(), role)
    for (const route of routes) {
      assert.equal(route.label.messageKey, `money.route.${route.id}`, `${role} ${route.id}`)
      assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], `${role} ${route.id}`)
      assert.equal(route.label.messages['es-US'], spanish[route.id], `${role} ${route.id}`)
      assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${role} ${route.id} is translated`)
    }
  }
})

test('the rail names every money screen in the person\'s language', () => {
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
