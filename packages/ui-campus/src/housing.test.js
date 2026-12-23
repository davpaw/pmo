import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { housingCoordinatorModule, renderHousing, studentAffairsModule } from './index.js'
import { HOUSING_MESSAGES } from './housing-copy.js'
import { coverHalls, minimumDraft, minimumEffect, reserveDraft, reserveEffect, settingHistory } from './housing-part.js'

// Step 8.14.23: one name for the reserve, the halls that could cover a shortfall, effects before Save, confirmed proposals, Spanish.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'housing-coordinator') => { const store = createHost({ modules: [housingCoordinatorModule, studentAffairsModule], clock, preferences }); store.setRole(role); store.navigate('housing'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the reserve has one name and the shortfall names the halls that could cover it', () => {
  const out = page(open())
  assert.match(out, /<dt>Accessible reserve<\/dt><dd>2<\/dd>/)
  assert.match(out, /Accessible beds held in the reserve/)
  assert.doesNotMatch(out, /Held in the accessible reserve|Accessible beds held back/)
  assert.match(out, /so the reserve is short by 2/)
  assert.match(out, /Halls with open beds: Panther Hall, Brackenridge Hall, and Bouquet Gardens/)
  assert.match(out, /Litchfield Towers · first year · 0 open beds/)
  assert.deepEqual(coverHalls({ accessibleReserveBeds: 2 }).map((hall) => hall.name), ['Panther Hall', 'Brackenridge Hall', 'Bouquet Gardens'])
})

test('counts under five stay a floor, in words', () => {
  const out = page(open())
  assert.match(out, /Need an accessible room<\/dt><dd>Fewer than 5<\/dd>/)
  assert.doesNotMatch(out, /fewer than 5/)
  assert.match(page(open({ language: 'es-US', locale: 'es-US' })), /Menos de 5/)
})

test('a hall opens with its open beds', () => {
  const store = open()
  assert.equal(store.openHall('Nowhere').code, 'UNKNOWN_HALL')
  assert.equal(store.openHall('Panther Hall').ok, true)
  assert.match(page(store), /15 of the 43 open beds in all halls are in this hall/)
  store.openHall('Panther Hall')
  assert.doesNotMatch(page(store), /data-hall-detail/)
})

test('a setting shows its effect from the housing data before Save', () => {
  assert.deepEqual(reserveEffect({ accessibleReserveBeds: 2 }, 0), { short: 0, shortNow: 2, general: 43, generalNow: 43 })
  assert.equal(minimumEffect({ minScore: 60, sleepWeight: 3, cleanlinessWeight: 3, guestsWeight: 3 }, 90).direction, 'less')
  const store = open()
  assert.equal(store.previewHousingRule('0').ok, true)
  assert.match(page(store), /What a reserve of 0 beds would change/)
  assert.match(page(store), /would be short by 0, compared with 2 now/)
  assert.equal(store.previewHousingRule('11').code, 'HOUSING_RULE_REJECTED')
  assert.equal(store.previewRoommateRule('90').ok, true)
  assert.match(page(store), /Fewer pairs would be proposed/)
  assert.match(page(store), /Pair counts under 5 are not shown/)
  assert.equal(store.previewRoommateRule('39').code, 'ROOMMATE_RULE_REJECTED')
})

test('an assistant suggestion changes nothing until the coordinator confirms, then follows the same rules and ledger', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(store.proposeHousingChange().code, 'NO_QUESTION_OPEN')
  assert.equal(store.askHousing('reserve').ok, true)
  assert.match(page(store), /Suggested: set the accessible reserve to 0/)
  assert.equal(reserveDraft({ accessibleReserveBeds: 2 }), 0)
  assert.equal(store.proposeHousingChange().ok, true)
  assert.match(page(store), /Nothing has changed until you confirm/)
  assert.equal(store.getState().housingRule.accessibleReserveBeds, 2)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.confirmHousingProposal(true).changed, true)
  assert.equal(store.getState().housingRule.accessibleReserveBeds, 0)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.housing_reserve_changed')
  assert.match(page(store), /Saved: the accessible reserve is now 0 beds/)
  assert.match(page(store), /changed the accessible reserve on .*: from 2 to 0 beds/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(settingHistory(store.getState().ledger).length, 1)
  assert.equal(reserveDraft({ accessibleReserveBeds: 0 }), null)
  store.askHousing('minimum')
  const draft = minimumDraft(store.getState().roommateRule)
  if (draft == null) assert.equal(store.proposeHousingChange().code, 'NO_SUGGESTION')
  else { store.proposeHousingChange(); assert.equal(store.confirmHousingProposal(false).cancelled, true); assert.equal(store.getState().hsProposal, null) }
  assert.equal(store.askHousing('other').code, 'UNKNOWN_TOPIC')
})

test('a crew is only requested after confirmation and the request is recorded', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(store.proposeCrewRequest().ok, true)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.confirmHousingProposal(true).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'housing.crew_requested')
  assert.match(page(store), /booking is made by the repair office/)
  assert.equal(store.confirmHousingProposal(true).code, 'NO_PROPOSAL')
})

test('other roles see counts only and cannot use the review actions', () => {
  const store = open({}, 'student-affairs')
  assert.equal(store.openHall('Panther Hall').code, store.previewHousingRule('1').code)
  assert.equal(store.askHousing('reserve').code, 'POLICY_DENIED')
})

test('the screen reads in Spanish with every message present and the dates and role from the locale', () => {
  const store = open({ language: 'es-US', locale: 'es-US' })
  store.askHousing('reserve'); store.previewHousingRule('0'); store.previewRoommateRule('90')
  const out = page(store)
  assert.match(out, /Alojamiento/)
  assert.match(out, /Reserva accesible/)
  assert.match(out, /Cuadrillas de reparación el 20 oct 2026/)
  assert.match(out, /Plomería/)
  assert.doesNotMatch(out, /beds\.|hall\.row|effect\.|assist\./)
  const en = HOUSING_MESSAGES['en-US'], es = HOUSING_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  for (const key of Object.keys(en)) assert.deepEqual([...en[key].matchAll(/\{(\w+)(?=[,}])/g)].map((found) => found[1]).sort(), [...es[key].matchAll(/\{(\w+)(?=[,}])/g)].map((found) => found[1]).sort(), key)
  assert.match(page(open({ language: 'en-US', locale: 'en-US' })), /Repair crews on Oct 20, 2026/)
  const other = (preferences) => toHtml(renderHousing({ ...open(preferences).getState(), role: 'student-affairs' }))
  assert.match(other({}), /Only the housing coordinator changes these settings/)
  assert.match(other({ language: 'es-US', locale: 'es-US' }), /Solo la coordinación de alojamiento/)
  assert.doesNotMatch(other({}), /data-action="hall-open"|data-form=/)
})
