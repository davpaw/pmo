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

// Step 8.14.30: pace by plan type and over the term.
import { createDiningService } from '@highered/food-plans'
import { toHtml } from '@highered/shared-ui'
import { renderDiningTrend } from './dining-trend.js'

const snapshots = (date, termProgress, remaining, count) => Array.from({ length: count }, (_, i) => ({ date, termProgress, studentId: `S${i}`, planId: 'block-120', swipesRemaining: remaining }))
const withHistory = () => createDiningService(undefined, { snapshots: [...snapshots('2026-09-10', 0.25, 90, 20), ...snapshots('2026-09-10', 0.25, 0, 3), ...snapshots('2026-10-10', 0.5, 30, 8), ...snapshots('2026-10-10', 0.5, 60, 12)] })
const rule = { paceTolerancePct: 15 }
const stateFor = (preferences) => ({ preferences })

test('the screen lists every plan and says there is no history, instead of drawing zeros', () => {
  const out = page(open())
  assert.match(out, /Pace by plan type/)
  for (const name of ['Block 120', 'Block 160', 'Unlimited', 'Commuter 50']) assert.match(out, new RegExp(name))
  assert.match(out, /No history is recorded yet/)
  assert.doesNotMatch(out, /data-trend-date/)
  assert.doesNotMatch(out, /S1\d{6}/)
})

test('a group under five reads as a floor in every cell and nobody is named', () => {
  const out = toHtml(renderDiningTrend(stateFor({}), rule, withHistory()))
  assert.match(out, /Block 120: 232 accounts|Block 120: [\d,]+ accounts/)
  assert.match(out, /fewer than 5/)
  assert.match(out, /“fewer than 5”/)
  assert.doesNotMatch(out, /\bS\d+\b/)
})

test('recorded history gives dated rows and a stated change, with masked counts when under five', () => {
  const out = toHtml(renderDiningTrend(stateFor({}), rule, withHistory()))
  assert.match(out, /data-trend-date="2026-09-10"[^>]*>Sep 10, 2026 · 25% of the term gone · running low fewer than 5/)
  assert.match(out, /data-trend-date="2026-10-10"[^>]*>Oct 10, 2026 · 50% of the term gone · running low 8/)
  assert.match(out, /Some counts are under five, so the change/)
  assert.match(out, /saved tolerance of 15%/)
})

test('history in Spanish uses locale dates and percentages, and every new message exists in both languages', () => {
  const out = toHtml(renderDiningTrend(stateFor({ language: 'es-US', locale: 'es-ES' }), rule, withHistory()))
  assert.match(out, /10 sept 2026|10 sept\. 2026|10 oct 2026/)
  assert.match(out, /del período transcurrido/)
  assert.match(out, /menos de 5/)
  assert.doesNotMatch(out, /trend\.|plans\.|cell\./)
  const none = toHtml(renderDiningTrend(stateFor({ language: 'es-US', locale: 'es-ES' }), rule))
  assert.match(none, /Aún no hay historial registrado/)
  for (const key of ['plans.row', 'trend.row', 'cell.below', 'cell.withheld', 'trend.none']) assert.ok(DINING_MESSAGES['es-US'][key] && DINING_MESSAGES['en-US'][key], key)
  const placeholders = (text) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((found) => found[1]))].sort().join()
  for (const key of Object.keys(DINING_MESSAGES['en-US'])) assert.equal(placeholders(DINING_MESSAGES['es-US'][key]), placeholders(DINING_MESSAGES['en-US'][key]), key)
})
