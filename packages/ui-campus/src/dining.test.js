import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { diningManagerModule, housingCoordinatorModule } from './index.js'
import { DINING_MESSAGES } from './dining-copy.js'

// Step 8.14.19: the dining labels follow the saved tolerance, a tolerance can be previewed before Save, and a reminder is only requested after confirmation.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => { const store = createHost({ modules: [housingCoordinatorModule, diningManagerModule], clock, preferences }); store.setRole('dining-manager'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the two flag labels show the saved tolerance, not a fixed 15%', () => {
  const store = open()
  assert.match(page(store), /Running low \(ahead of pace by more than 15%\)/)
  assert.equal(store.setDiningRule({ paceTolerancePct: 25 }).changed, true)
  const out = page(store)
  assert.match(out, /Running low \(ahead of pace by more than 25%\)/)
  assert.match(out, /Barely used \(behind pace by more than 25%\)/)
  assert.doesNotMatch(out, /more than 15%/)
})

test('changing the tolerance shows the new counts before Save and records nothing', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(store.previewDiningRule('5').ok, true)
  const out = page(store)
  assert.match(out, /If you save 5%/)
  assert.match(out, /Nothing is saved until you choose Save/)
  assert.equal(store.getState().diningRule.paceTolerancePct, 15)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.previewDiningRule('99').code, 'DINING_RULE_REJECTED')
  assert.doesNotMatch(page(store), /If you save/)
  store.meta.bindings.change['dining-preview'](store, { value: '30' })
  assert.match(page(store), /If you save 30%/)
})

test('a reminder is requested only after confirmation, is recorded, and sends nothing', () => {
  const store = open()
  assert.equal(store.requestDiningReminder('running-low', false).code, 'CONFIRMATION_REQUIRED')
  assert.equal(store.requestDiningReminder('everyone', true).code, 'UNKNOWN_AUDIENCE')
  assert.equal(store.getState().diningReminder, null)
  assert.equal(store.requestDiningReminder('running-low', true).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'dining.reminder_requested')
  const out = page(store)
  assert.match(out, /Nothing was sent from this demonstration/)
  assert.match(out, /only to students who agreed to balance messages/)
  assert.match(out, /name="confirm" value="yes" required/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('only the dining manager can preview or request', () => {
  const store = open()
  store.setRole('housing-coordinator')
  assert.equal(store.previewDiningRule('10').code, 'POLICY_DENIED')
  assert.equal(store.requestDiningReminder('underused', true).code, 'POLICY_DENIED')
})

test('the screen reads in Spanish with locale percentages and every message present', () => {
  const out = page(open({ language: 'es-US', locale: 'es-ES' }))
  assert.match(out, /Ritmo de los planes/)
  assert.match(out, /por encima del ritmo en más de 15\s?%/)
  assert.doesNotMatch(out, /pace\.|rule\.|reminder\./)
  assert.deepEqual(Object.keys(DINING_MESSAGES['es-US']).sort(), Object.keys(DINING_MESSAGES['en-US']).sort())
})
