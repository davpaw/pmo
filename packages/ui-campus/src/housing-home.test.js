import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { housingCoordinatorModule, diningManagerModule, parkingManagerModule, safetyResponderModule, eventsModeratorModule, studentAffairsModule } from './index.js'
import { HOUSING_HOME_MESSAGES } from './housing-home.js'

const page = store => renderAppHtml(store.getState(), store.meta)

test('housing Home keeps its desktop entry and cards open the existing forms', () => {
  const store = createHost({ modules: [housingCoordinatorModule] })
  assert.equal(store.getState().route, 'housing-home')
  assert.deepEqual(store.meta.routes['housing-coordinator'].map(route => route.id), ['housing-home', 'housing'])
  assert.equal(housingCoordinatorModule.mobile.cards.length, 3)
  assert.ok(housingCoordinatorModule.mobile.cards.every(card => card.route === 'housing'))
  assert.equal((page(store).match(/<h1[\s>]/g) || []).length, 1)
  assert.match(page(store), /data-action="navigate" data-route="housing"[^>]*>Open Housing/)
  assert.doesNotMatch(page(store), /data-form="(?:housing|roommate)-rule"/)
  store.navigate('housing')
  assert.match(page(store), /data-form="housing-rule"/)
  assert.match(page(store), /data-form="roommate-rule"/)
  store.navigate('housing-home')
  assert.match(page(store), /Open Housing/)
  assert.deepEqual(housingCoordinatorModule.grants, ['rules.housing', 'rules.roommate'])
})

test('new Home messages and navigation follow saved language with key and placeholder parity', () => {
  const en = HOUSING_HOME_MESSAGES['en-US'], es = HOUSING_HOME_MESSAGES['es-US']
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort())
  for (const key of Object.keys(en)) assert.deepEqual(en[key].match(/\{\w+\}/g), es[key].match(/\{\w+\}/g), key)
  const store = createHost({ modules: [housingCoordinatorModule], preferences: { language: 'es-US', locale: 'es-US', dir: 'rtl', textSize: 2 } })
  assert.match(page(store), /<h1[^>]*>Inicio<\/h1>/)
  assert.match(page(store), /Abrir Housing/)
  assert.match(page(store), /Abra la pantalla existente/)
})

test('connected Home quietly loads the existing reads and keeps assigned review controls on Housing', async () => {
  const calls = []
  const proposal = { id: 'fixture-housing-request', revision: 'r1', status: 'awaiting_approval', workUnitIds: ['highered.housing.visitor-registration'] }
  const store = createHost({ modules: [housingCoordinatorModule], platform: { url: 'https://college.example', fetchImpl: async (url, options) => {
    const path = new URL(url).pathname; calls.push([path, options.method])
    return { status: 200, json: async () => path.endsWith('/auth/session') ? { actor: { id: 'fixture-housing-person', roles: ['housing-coordinator'] } } : path.endsWith('/inbox') ? { queue: [proposal], recent: [] } : { data: { marker: 'fixture-server-evidence' } } }
  } } })
  await store.ready
  assert.equal(store.getState().route, 'housing-home')
  for (const id of ['campus-housing', 'campus-roommates', 'campus-inbox']) assert.equal(store.getState().resources[id].status, 'loaded', id)
  assert.equal((page(store).match(/<h1[\s>]/g) || []).length, 1)
  assert.doesNotMatch(page(store), /fixture-server-evidence|fixture-housing-request|data-form="campus-decision"/)
  store.navigate('housing'); await store.load()
  assert.match(page(store), /fixture-server-evidence/)
  assert.match(page(store), /data-form="campus-decision"/)
  assert.doesNotMatch(page(store), /data-form="housing-rule"/)
  store.navigate('housing-home'); await store.load()
  assert.match(page(store), /Open Housing/)
  assert.ok(calls.every(([, method]) => method === 'GET'))
})

test('the other five campus roles retain their routes and landings', () => {
  for (const [module, landing, routes] of [
    [diningManagerModule, 'dining', ['dining']], [parkingManagerModule, 'parking', ['parking']],
    [safetyResponderModule, 'safety', ['safety']], [eventsModeratorModule, 'announcements', ['announcements', 'events', 'moderation']],
    [studentAffairsModule, 'inbox', ['inbox', 'announcements', 'moderation']],
  ]) {
    const store = createHost({ modules: [module] })
    assert.equal(store.getState().route, landing)
    assert.deepEqual(store.meta.routes[module.role.id].map(route => route.id), routes)
    assert.equal(store.navigate('housing-home').ok, false)
  }
})
