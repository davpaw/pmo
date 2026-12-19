import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { studentModule, STUDENT_ROUTES } from './index.js'
import { MAP_MESSAGES } from './map-copy.js'
import { ACCEPTANCE_MESSAGES } from './acceptance-copy.js'
import { mapBindings, mapModel, renderMap } from './map-view.js'

// Step 8.27.55: the Campus map screen.
const host = (language = 'en-US') => { const store = createHost({ modules: [studentModule], clock: () => new Date('2026-12-08T14:00:00Z'), preferences: { language, locale: language, timeZone: 'America/New_York' } }); store.navigate('map'); return store }
const click = (store, building) => mapBindings.click['map-focus'](store, { dataset: { building } })

test('the rail has a Campus map entry', () => {
  assert.ok(STUDENT_ROUTES.some((route) => route.id === 'map'))
  const store = host()
  assert.match(renderAppHtml(store.getState(), store.meta), /data-route="map"[^>]*>(?:<span[^>]*>⌖<\/span>)?Campus map/)
})

test('with no building the whole campus is drawn with the list of buildings and no note', () => {
  const store = host(), out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-map-state="all"/)
  assert.equal((out.match(/class="map__b[ "]/g) || []).length, 13)
  assert.equal((out.match(/data-action="map-focus"/g) || []).length, 13)
  assert.doesNotMatch(out, /data-map-note|data-map-highlighted/)
})

test('a known building is highlighted and named as text beside the map, in English and Spanish', () => {
  for (const [language, said, note] of [['en-US', /Highlighted: Wesley W\. Posvar Hall/, 'Campus map with 13 buildings; Wesley W. Posvar Hall is highlighted'], ['es-US', /Resaltado: Wesley W\. Posvar Hall/, 'Mapa del campus con 13 edificios; Wesley W. Posvar Hall está resaltado']]) {
    const store = host(language)
    assert.deepEqual(click(store, 'Posvar Hall 1500').ok, true)
    const out = renderAppHtml(store.getState(), store.meta)
    assert.match(out, /data-map-state="building"/, language)
    assert.match(out, said, language)
    assert.equal((out.match(/map__b--on/g) || []).length, 1, 'exactly one building is highlighted')
    assert.ok(out.includes(`aria-label="${note}"`), language)
    assert.match(out, /aria-pressed="true"/)
  }
})

test('an unknown building shows the whole campus and a plain note, never an error', () => {
  const store = host()
  click(store, 'Frick Fine Arts')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-map-state="unknown"/)
  assert.match(out, /“Frick Fine Arts” is not on the map yet\. Here is the whole campus\./)
  assert.doesNotMatch(out, /map__b--on|role="alert"|error/i)
  assert.equal((out.match(/data-action="map-focus"/g) || []).length, 14, 'the 13 buildings and the way back to the whole campus')
  click(store, '')
  assert.match(renderAppHtml(store.getState(), store.meta), /data-map-state="all"/)
})

test('the keyboard path is the list: every building is a real button in reading order, the chosen one is marked, and the map graphic is labelled', () => {
  const store = host()
  click(store, 'Hillman Library')
  const out = renderAppHtml(store.getState(), store.meta)
  const list = out.slice(out.indexOf('data-map-list'), out.indexOf('</ul>', out.indexOf('data-map-list')))
  assert.equal((list.match(/<button type="button"/g) || []).length, 13)
  assert.equal((list.match(/aria-pressed="true"/g) || []).length, 1)
  assert.equal((list.match(/aria-pressed="false"/g) || []).length, 12)
  assert.match(list, /aria-pressed="true"[^>]*>Hillman Library/)
  assert.match(out, /<svg class="map__svg"[^>]*viewBox="0 0 100 100" role="img" aria-label="/)
  assert.match(out, /<h1 id="map-title">Campus map<\/h1>/)
})

test('connected, the choice lives in the host view state', () => {
  const state = { role: 'student', remote: true, actor: { id: 's', roles: ['student'] }, preferences: { language: 'en-US', locale: 'en-US' }, viewState: { mapBuilding: 'WWPH' } }
  assert.equal(mapModel(state).found.id, 'posvar-hall')
  assert.match(toHtml(renderMap(state)), /data-map-state="building"/)
  let kept = null
  const store = { getState: () => state, setViewState: (patch) => { kept = patch; return { ok: true } } }
  mapBindings.click['map-focus'](store, { dataset: { building: 'Hillman Library' } })
  assert.deepEqual(kept, { mapBuilding: 'Hillman Library' })
})

test('English and Spanish map copy have the same keys and placeholders and are in the shared catalog', () => {
  assert.deepEqual(Object.keys(MAP_MESSAGES['es-US']).sort(), Object.keys(MAP_MESSAGES['en-US']).sort())
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
  for (const key of Object.keys(MAP_MESSAGES['en-US'])) { assert.equal(holes(MAP_MESSAGES['es-US'][key]), holes(MAP_MESSAGES['en-US'][key]), key); assert.equal(ACCEPTANCE_MESSAGES['es-US'][key], MAP_MESSAGES['es-US'][key]) }
})
