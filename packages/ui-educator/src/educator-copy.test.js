import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { EDUCATOR_MESSAGES, educatorText, errorText } from './educator-copy.js'
import { EDUCATOR_ERRORS } from './data.js'
import { educatorModule } from './index.js'

// Step 8.81.2: every word is a catalogue message in en-US and es-US (G-036).
const en = EDUCATOR_MESSAGES['en-US']; const es = EDUCATOR_MESSAGES['es-US']

test('both catalogues have the same ids, none empty, and every error code has text', () => {
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  for (const catalogue of [en, es]) for (const [id, value] of Object.entries(catalogue)) assert.ok(value.trim(), id)
  for (const code of Object.keys(EDUCATOR_ERRORS)) { assert.ok(en[`error.${code}`], code); assert.ok(es[`error.${code}`], code) }
  assert.equal(errorText({}, 'SOMETHING_NEW'), 'SOMETHING_NEW')
})

test('plurals follow the language and the page changes language', () => {
  const spanish = { preferences: { language: 'es-US', locale: 'es-US' } }
  assert.equal(educatorText(spanish, 'classes.card', { term: 'Otoño', sections: 1, size: 1 }), 'Otoño · 1 sección · 1 estudiante')
  assert.match(educatorText(spanish, 'classes.card', { term: 'Otoño', sections: 2, size: 5 }), /2 secciones · 5 estudiantes/)
  assert.equal(educatorText({ preferences: { language: 'fr-FR' } }, 'classes.title'), 'My classes')
  const store = createHost({ modules: [educatorModule], clock: () => new Date('2026-10-18T14:00:00Z') }); store.setRole('educator'); store.navigate('classes')
  const english = renderAppHtml({ ...store.getState(), preferences: { language: 'en-US', locale: 'en-US' } }, store.meta)
  const spanishPage = renderAppHtml({ ...store.getState(), preferences: { language: 'es-US', locale: 'es-US' } }, store.meta)
  assert.match(english, /<h2 id="classes-h">My classes/); assert.match(spanishPage, /<h2 id="classes-h">Mis clases/); assert.doesNotMatch(spanishPage, /<h2 id="classes-h">My classes/)
})
