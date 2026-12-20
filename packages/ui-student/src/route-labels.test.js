import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { STUDENT_ROUTES, studentModule } from './index.js'

// Step 8.27.47: every student screen is named by a translated route label message, in English and Spanish.
const SPANISH = { home: 'Inicio', schedule: 'Horario', housing: 'Vivienda', registration: 'Inscripción y eventos', requests: 'Solicitudes', progress: 'Avance del título', money: 'Dinero', 'academic-support': 'Apoyo', trust: 'Privacidad', profile: 'Mi perfil', map: 'Mapa del campus' }

test('every student route label is a message with the same key in en-US and es-US', () => {
  assert.deepEqual(STUDENT_ROUTES.map((route) => route.id).sort(), Object.keys(SPANISH).sort())
  for (const route of STUDENT_ROUTES) {
    assert.equal(route.label.messageKey, `student.route.${route.id}`, route.id)
    assert.deepEqual(Object.keys(route.label.messages).sort(), ['en-US', 'es-US'], route.id)
    assert.equal(route.label.messages['es-US'], SPANISH[route.id], route.id)
    assert.notEqual(route.label.messages['en-US'], route.label.messages['es-US'], `${route.id} is translated`)
  }
})

test('the rail names every screen in the student\'s language', () => {
  for (const [language, pick] of [['en-US', 'en-US'], ['es-US', 'es-US']]) {
    const store = createHost({ modules: [studentModule], preferences: { language, locale: language } })
    store.setRole('student')
    const rail = renderAppHtml(store.getState(), store.meta)
    for (const route of STUDENT_ROUTES) assert.ok(rail.includes(`>${route.label.messages[pick]}</`) || rail.includes(route.label.messages[pick]), `${language} ${route.id}`)
  }
})
