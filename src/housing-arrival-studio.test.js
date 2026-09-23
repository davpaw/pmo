import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildHousingArrivalView,
  HOUSING_ARRIVAL_SERVICES,
  HOUSING_ARRIVAL_VIEWS,
  normalizeHousingArrivalState,
  renderHousingArrivalStudio,
} from './housing-arrival-studio.js'

const source = await readFile(new URL('./housing-arrival-studio.js', import.meta.url), 'utf8')

test('housing arrival services cover help, shared resources, and guest access', () => {
  assert.deepEqual(HOUSING_ARRIVAL_VIEWS.map((view) => view.id), ['arrival', 'reservations', 'guests', 'operations'])
  assert.equal(HOUSING_ARRIVAL_SERVICES.help.length, 3)
  assert.equal(HOUSING_ARRIVAL_SERVICES.storage.length, 2)
  assert.equal(HOUSING_ARRIVAL_SERVICES.carts.length, 2)
  assert.deepEqual(
    normalizeHousingArrivalState({ storageReservation: 'storage-am', cartReservation: 'cart-midday', guestRegistered: true }),
    { view: 'arrival', helpRequested: '', storageReservation: 'storage-am', cartReservation: 'cart-midday', guestRegistered: true, temporaryParkingRequested: false },
  )
})

test('arrival plan keeps security and accommodation decisions with authorized teams', () => {
  const view = buildHousingArrivalView({ helpRequested: 'arrival-guide', storageReservation: 'storage-am', guestRegistered: true })
  assert.equal(view.requestedServices.length, 3)
  assert.equal(view.operations.length, 4)
  const html = renderHousingArrivalStudio({ escapeHtml: String })
  assert.match(html, /cannot infer an accommodation, grant building access/)
  assert.match(source, /authorized security and parking teams/)
  assert.match(source, /GET \/v1\/housing\/arrival-resources\/availability/)
})
