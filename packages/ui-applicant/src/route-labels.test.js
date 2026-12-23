import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { APPLICANT_ROUTES, applicantModule } from './index.js'

// Step 8.12.7: every applicant screen is named by a translated route label message, in English and Spanish.
const SPANISH = { journey: 'Mi solicitud', notices: 'Avisos' }

test('every applicant route label is a message with the same key in en-US and es-US', () => {
  assert.deepEqual(APPLICANT_ROUTES.map((route) => route.id).sort(), Object.keys(SPANISH).sort())
  for (const route of APPLICANT_ROUTES) {
    assert.equal(route.label.messageKey, `applicant.route.${route.id}`, route.id)
    assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], route.id)
    assert.equal(route.label.messages['es-US'], SPANISH[route.id], route.id)
    assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${route.id} is translated`)
  }
})

test('the rail names every applicant screen in the applicant\'s language', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = createHost({ modules: [applicantModule], preferences: { language, locale: language } })
    store.setRole('applicant')
    const out = renderAppHtml(store.getState(), store.meta)
    for (const route of APPLICANT_ROUTES) assert.ok(out.includes(route.label.messages[language]), `${language} ${route.id}`)
  }
})
