import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { catalogManagerModule, registrarCatalogModule } from './index.js'
import { SOURCE_REVIEW_MESSAGES } from './source-review-copy.js'
import { bulkGroups, proposalFor } from './source-review-view.js'

// Step 8.15.13: the Source review screen lists the waiting conflicts with both values and a count, compares one side by side, records a
// person's decision with a reason, asks for confirmation (also in bulk), and shows the assistant's proposal as a draft only.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => { const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], clock, preferences }); store.navigate('source-review'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the queue lists every waiting conflict with both values and a count, and says dates are not held', () => {
  const out = page(open())
  assert.match(out, /<h1 id="review-h">Source review<\/h1>/)
  assert.match(out, /3 conflicts are waiting for a decision\./)
  assert.equal((out.match(/data-conflict="CONF-/g) ?? []).length, 3)
  assert.match(out, /NPHS1520<\/strong> · State and Local Framework for Emergency Preparedness/)
  assert.match(out, /Credits: Registrar value 3 and Department value 4/)
  assert.match(out, /do not hold a date or an age/)
  assert.doesNotMatch(out, /staged|mapped value|Catalog source review|Compare staged/)
  assert.match(out, /Back to Releases: 3 open source conflicts block the draft\./)
})

test('the side-by-side compare shows both values and what the draft will use, and follows the chosen conflict', () => {
  const store = open()
  let out = page(store)
  assert.match(out, /data-compare="CONF-1"/)
  assert.match(out, /<th scope="col" data-source="Registrar import">Registrar value<\/th><th scope="col" data-source="Department submission">Department value<\/th>/)
  assert.match(out, /If you approve the Department value, the draft release uses 4 for Credits of NPHS1520 /)
  store.reviewConflict('CONF-3')
  out = page(store)
  assert.match(out, /data-compare="CONF-3"/)
})

test('the assistant proposal is a labelled draft with its evidence and a typo flag, and approves nothing', () => {
  const store = open()
  store.reviewConflict('CONF-3')
  const out = page(store)
  assert.match(out, /Assistant proposal \(draft\)/)
  assert.match(out, /It approves nothing and sends nothing/)
  assert.match(out, /Proposed value: the Registrar value \(10\)\./)
  assert.match(out, /Possible typo: 10 is an unusually high number of credits/)
  assert.match(out, /Suggested reason if you send it back: Please confirm the Credits for SLOVAK0221/)
  assert.equal(store.getState().sourceDecisions.length, 0)
  assert.equal(proposalFor({ field: 'credits', values: [{ source: 'Registrar import', value: 3 }, { source: 'Department submission', value: 4 }] }).typo, null)
})

test('a decision needs a confirmation and a reason, and records the person, the value and the reason', () => {
  const store = open()
  assert.equal(store.decideConflicts(['CONF-1'], 'approve:Registrar import', 'Matches the record', false).code, 'CONFIRMATION_REQUIRED')
  assert.equal(store.decideConflicts(['CONF-1'], 'approve:Registrar import', ' ', true).code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.decideConflicts(['CONF-1'], 'approve:Nobody', 'Matches the record', true).code, 'UNKNOWN_CHOICE')
  assert.equal(store.decideConflicts(['nope'], 'send-back', 'Please confirm', true).code, 'NOT_FOUND')
  assert.equal(store.getState().sourceDecisions.length, 0)
  const ledger = store.getState().ledger.length
  assert.equal(store.decideConflicts(['CONF-1'], 'approve:Registrar import', 'Matches the record we hold', true).ok, true)
  const [decision] = store.getState().sourceDecisions
  assert.deepEqual([decision.conflictId, decision.decision, decision.source, decision.value, decision.reason], ['CONF-1', 'approve', 'Registrar import', 3, 'Matches the record we hold'])
  assert.ok(decision.by && decision.at)
  assert.equal(store.getState().ledger.length, ledger + 1)
  assert.equal(store.getState().ledger.at(-1).action, 'catalog.source_value_approved')
  assert.equal(store.decideConflicts(['CONF-1'], 'send-back', 'Again', true).code, 'ALREADY_DECIDED')
  const out = page(store)
  assert.match(out, /NPHS1520 State and Local Framework for Emergency Preparedness: approved the Registrar value \(3\) on Oct 18, 2026 by .*The draft release uses 3 for Credits\. Reason: Matches the record we hold/)
  assert.match(out, /2 conflicts are waiting for a decision\. 1 conflict has a decision\./)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('an approved value closes the conflict for the gate; a conflict sent back stays open', () => {
  const store = open()
  store.decideConflicts(['CONF-1'], 'approve:Department submission', 'Department confirmed in writing', true)
  assert.match(page(store), /Back to Releases: 2 open source conflicts block the draft\./)
  store.decideConflicts(['CONF-2'], 'send-back', 'Please confirm the credits', true)
  assert.match(page(store), /Back to Releases: 2 open source conflicts block the draft\./)
  assert.match(page(store), /sent back to the department on Oct 18, 2026/)
  store.navigate('releases')
  assert.match(page(store), /Gate not met: 2 open source conflicts, 0 allowed\./)
  store.navigate('publication-gate')
  assert.match(page(store), /Open source conflicts: 2 found, 0 allowed/)
})

test('a bulk decision needs one confirmation, covers only identical patterns and is recorded once per conflict', () => {
  const store = open()
  const out = page(store)
  assert.match(out, /data-bulk="credits\|1"/)
  assert.match(out, /3 conflicts have the same pattern: Credits differs by 1 between the two sources \(NPHS1520, BUSHRM1677, SLOVAK0221\)/)
  assert.match(out, /data-action="source-wizard-start" data-key="bulk:credits\|1">Decide these conflicts together</)
  assert.doesNotMatch(out.slice(out.indexOf('data-source-review')), /data-form="source-decision"|type="checkbox"|<textarea/, 'the decision forms are wizards now')
  assert.equal(store.decideConflicts(['CONF-1', 'CONF-2', 'CONF-3'], 'approve:Registrar import', 'Registrar import matches the program', false).code, 'CONFIRMATION_REQUIRED')
  assert.equal(store.getState().sourceDecisions.length, 0)
  const ledger = store.getState().ledger.length
  assert.deepEqual(store.decideConflicts(['CONF-1', 'CONF-2', 'CONF-3'], 'approve:Registrar import', 'Registrar import matches the program', true), { ok: true, decided: 3 })
  assert.equal(store.getState().ledger.length, ledger + 3)
  assert.equal(store.getState().sourceDecisions.length, 3)
  assert.match(page(store), /No conflicts are waiting for a decision\./)
  assert.match(page(store), /Back to Releases: no open source conflict blocks the draft\./)
  assert.equal(bulkGroups([{ field: 'credits', values: [{ value: 3 }, { value: 4 }] }, { field: 'credits', values: [{ value: 3 }, { value: 6 }] }]).length, 0)
})

test('only the catalog manager can decide, and the assistant has no path that decides', () => {
  const store = open()
  store.setRole('registrar')
  assert.equal(store.decideConflicts(['CONF-1'], 'send-back', 'Not mine to decide', true).code, 'POLICY_DENIED')
  const source = readFileSync(new URL('./source-review-view.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /decideConflicts|store\./, 'the view only draws; deciding is the form submit')
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/)
})

test('the screen reads in Spanish and every message exists in both languages', () => {
  const out = page(open({ language: 'es-US', locale: 'es-US' }))
  assert.match(out, /Revisión de fuentes/)
  assert.match(out, /3 conflictos están pendientes de decisión\./)
  assert.match(out, /Créditos: Valor del registrador 3 y Valor del departamento 4/)
  assert.match(out, /Propuesta del asistente \(borrador\)/)
  assert.doesNotMatch(out, /\{|\[object|undefined|[ >](assist|decide|bulk|queue|compare)\.[a-z]/)
  assert.deepEqual(Object.keys(SOURCE_REVIEW_MESSAGES['es-US']).sort(), Object.keys(SOURCE_REVIEW_MESSAGES['en-US']).sort())
})
