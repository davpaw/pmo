import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { ADVISOR_ROUTES, advisorModule } from './index.js'

// Step 8.10.13: every advisor screen is named by a translated route label message, in English and Spanish.
const SPANISH = { inbox: 'Decisiones' }

test('every advisor route label is a message with the same key in en-US and es-US', () => {
  assert.deepEqual(ADVISOR_ROUTES.map((route) => route.id).sort(), Object.keys(SPANISH).sort())
  for (const route of ADVISOR_ROUTES) {
    assert.equal(route.label.messageKey, `advisor.route.${route.id}`, route.id)
    assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], route.id)
    assert.equal(route.label.messages['es-US'], SPANISH[route.id], route.id)
    assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${route.id} is translated`)
  }
})

test('the rail names every advisor screen in the advisor\'s language', () => {
  for (const language of ['en-US', 'es-US']) {
    const store = createHost({ modules: [advisorModule], preferences: { language, locale: language } })
    store.setRole('advisor')
    const out = renderAppHtml(store.getState(), store.meta)
    for (const route of ADVISOR_ROUTES) assert.ok(out.includes(route.label.messages[language]), `${language} ${route.id}`)
  }
})
