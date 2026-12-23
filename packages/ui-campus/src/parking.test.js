import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { parkingManagerModule, renderParking, studentAffairsModule } from './index.js'
import { PARKING_MESSAGES } from './parking-copy.js'
import { alternativeFor, crowdedDraft, crowdedEffect, crowdedWithAlternatives, fineAgeing, fineEffect, parkingHistory } from './parking-part.js'

// Step 8.14.24: the saved crowded percent drives the words, money and percent from the locale, effects before Save, confirmed proposals, Spanish.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'parking-manager') => { const store = createHost({ modules: [parkingManagerModule, studentAffairsModule], clock, preferences }); store.setRole(role); store.navigate('parking'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const rule = { crowdedPct: 90 }, fine = { lateAfterDays: 30, lateFeePct: 25 }

test('the sentence and the Crowded tag follow the saved crowded percent', () => {
  const store = open()
  assert.match(page(store), /Lots at or over 90% full: 1 of 6\./)
  assert.equal((page(store).match(/>Crowded</g) || []).length, 1)
  assert.equal(store.setParkingRule({ crowdedPct: 80 }).changed, true)
  assert.match(page(store), /Lots at or over 80% full: 2 of 6\./)
  assert.equal((page(store).match(/>Crowded</g) || []).length, 2)
  assert.doesNotMatch(page(store), /at or over 90%/)
  assert.match(page(store), /Has space/)
  assert.doesNotMatch(page(store), />Space</)
})

test('the permit class and the nearby lot for the same permits show on a crowded lot', () => {
  const out = page(open())
  assert.match(out, /North Garage · commuter permits · 96% full · 32 spaces left/)
  assert.match(out, /data-lot-alternative="north-garage">Space for the same permits: South Lot, 122 spaces left\./)
  assert.equal(alternativeFor(rule, 'north-garage').name, 'South Lot')
  assert.equal(alternativeFor(rule, 'visitor-garage'), null)
  assert.equal(alternativeFor(rule, 'nowhere'), null)
  assert.equal(crowdedWithAlternatives(rule).length, 1)
})

test('gate answers are in words with no code, no name and no permit id', () => {
  const out = page(open())
  assert.match(out, /the permit works in this lot/)
  assert.match(out, /the permit is for a different kind of lot/)
  assert.doesNotMatch(out, /wrong-lot|wrong lot|PERMIT-|S1\d{6}/)
  assert.match(out, /Let in/)
  assert.match(out, /Turned away/)
})

test('money and percents come from the locale, with fines by age', () => {
  assert.match(page(open()), /Owed<\/dt><dd>\$100\.00/)
  assert.match(page(open()), /Of which late fees \(25%\)<\/dt><dd>\$10\.00/)
  assert.match(page(open({ language: 'es-US', locale: 'es-US' })), /Adeudado<\/dt><dd>\$100\.00/)
  assert.match(page(open({ language: 'en-US', locale: 'de-DE' })), /100,00/)
  assert.deepEqual(fineAgeing(fine), { within30: 1, within60: 1, over60: 0 })
  assert.match(page(open()), /Up to 30 days<\/dt><dd>1/)
})

test('a threshold shows what it would change before Save, from the same data', () => {
  assert.deepEqual(crowdedEffect(rule, 80), { now: 1, next: 2, added: ['Resident Lot A'], removed: [] })
  assert.deepEqual(crowdedEffect(rule, 100), { now: 1, next: 0, added: [], removed: ['North Garage'] })
  assert.equal(fineEffect(fine, 90).late, 0)
  assert.equal(fineEffect(fine, 90).owedCents, 9000)
  const store = open()
  assert.equal(store.previewParkingRule('80').ok, true)
  assert.match(page(store), /What 80% full would change/)
  assert.match(page(store), /2 lots would be crowded, compared with 1 now\./)
  assert.match(page(store), /Newly flagged: Resident Lot A\./)
  assert.equal(store.getState().parkingRule.crowdedPct, 90)
  assert.equal(store.previewParkingRule('69').code, 'PARKING_RULE_REJECTED')
  assert.equal(store.previewFineRule('90').ok, true)
  assert.match(page(store), /0 fines would be late, compared with 1 now\./)
  assert.match(page(store), /amount owed would be \$90\.00, compared with \$100\.00 now/)
  assert.equal(store.previewFineRule('91').code, 'FINE_RULE_REJECTED')
  assert.equal(store.getState().fineRule.lateAfterDays, 30)
})

test('the assistant suggests an alternative lot and nothing changes until the manager confirms', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(store.proposeParkingChange().code, 'NO_QUESTION_OPEN')
  assert.equal(store.askParking('other').code, 'UNKNOWN_TOPIC')
  assert.equal(store.askParking('lot').ok, true)
  assert.match(page(store), /North Garage is 96% full\. Holders of commuter permits can also use South Lot, which has 122 spaces left\./)
  assert.equal(store.proposeParkingChange().ok, true)
  assert.match(page(store), /offer South Lot as the alternative to North Garage for commuter permits\. Nothing is sent or changed until you confirm/)
  assert.equal(store.getState().ledger.length, ledger)
  assert.equal(store.confirmParkingProposal(false).cancelled, true)
  assert.equal(store.getState().pkProposal, null)
  store.proposeParkingChange()
  assert.equal(store.confirmParkingProposal(true).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'parking.alternative_lot_proposed')
  assert.equal(store.getState().parkingRule.crowdedPct, 90)
  assert.match(page(store), /nothing was sent from this screen/)
  assert.equal(store.confirmParkingProposal(true).code, 'NO_PROPOSAL')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('a lower crowded percent is proposed, then saved only after Confirm with the same rules and ledger entry', () => {
  const store = open()
  assert.equal(crowdedDraft(rule), 83)
  assert.equal(crowdedDraft({ crowdedPct: 70 }), null)
  store.askParking('threshold')
  assert.match(page(store), /Suggestion: lower the crowded percent to 83%/)
  assert.equal(store.proposeParkingChange().ok, true)
  assert.equal(store.getState().parkingRule.crowdedPct, 90)
  assert.equal(store.confirmParkingProposal(true).changed, true)
  assert.equal(store.getState().parkingRule.crowdedPct, 83)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.parking_crowded_changed')
  assert.match(page(store), /Saved: a lot now counts as crowded at 83% full\./)
  assert.match(page(store), /changed the crowded percent on .*: from 90% to 83%/)
  assert.equal(parkingHistory(store.getState().ledger).length, 1)
  store.setFineRule({ lateAfterDays: 20 })
  assert.equal(parkingHistory(store.getState().ledger)[0].setting, 'fine')
  assert.match(page(store), /from 30 to 20 days/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('no suggestion when no lot is crowded or none has room', () => {
  const store = open()
  store.setParkingRule({ crowdedPct: 100 })
  store.askParking('lot')
  assert.match(page(store), /No lot is crowded, so there is nothing to suggest\./)
  assert.equal(store.proposeParkingChange().code, 'NO_SUGGESTION')
})

test('another role cannot use the review actions and sees no controls', () => {
  const store = open({}, 'student-affairs')
  assert.equal(store.askParking('lot').code, 'POLICY_DENIED')
  assert.equal(store.previewParkingRule('80').code, 'POLICY_DENIED')
  const other = (preferences) => toHtml(renderParking({ ...open(preferences).getState(), role: 'student-affairs' }))
  assert.match(other({}), /Only the parking manager changes these settings/)
  assert.match(other({ language: 'es-US', locale: 'es-US' }), /Solo la administración de estacionamiento/)
  assert.doesNotMatch(other({}), /data-form=|data-action="parking-ask"/)
})

test('the screen reads in Spanish with every message present, in step with English', () => {
  const store = open({ language: 'es-US', locale: 'es-US' })
  store.askParking('lot'); store.previewParkingRule('80'); store.previewFineRule('20')
  const out = page(store)
  assert.match(out, /Estacionamiento/)
  assert.match(out, /permisos de viajeros/)
  assert.match(out, /Control de acceso/)
  assert.match(out, /el permiso es de otro tipo de lote/)
  assert.doesNotMatch(out, /lot\.row|gate\.|effect\.|assist\./)
  const en = PARKING_MESSAGES['en-US'], es = PARKING_MESSAGES['es-US']
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  for (const key of Object.keys(en)) assert.deepEqual([...en[key].matchAll(/\{(\w+)(?=[,}])/g)].map((found) => found[1]).sort(), [...es[key].matchAll(/\{(\w+)(?=[,}])/g)].map((found) => found[1]).sort(), key)
})
