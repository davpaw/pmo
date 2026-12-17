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

test('the queue lists every waiting conflict with both values and a count; the dates note is in the page explanation', () => {
  const store = open()
  const out = page(store)
  assert.match(out, /<h1 id="review-h">Source review<\/h1>/)
  assert.match(out, /3 waiting\./)
  assert.equal((out.match(/data-conflict="CONF-/g) ?? []).length, 3)
  assert.match(out, /NPHS1520<\/strong> · State and Local Framework for Emergency Preparedness/)
  assert.match(out, /Credits: Registrar value 3 and Department value 4/)
  assert.doesNotMatch(out, /do not hold a date or an age/, 'moved to the page explanation (8.2.41)')
  store.ask('About this page')
  assert.match(page(store), /The records hold no date for these values/)
  assert.doesNotMatch(out, /staged|mapped value|Catalog source review|Compare staged/)
  assert.match(out, /Back to Releases \(3\)/)
})

test('the side-by-side compare shows both values and what the draft will use, and follows the chosen conflict', () => {
  const store = open()
  let out = page(store)
  assert.match(out, /data-compare="CONF-1"/)
  assert.match(out, /<th scope="col" data-source="Registrar import">Registrar value<\/th><th scope="col" data-source="Department submission">Department value<\/th>/)
  assert.match(out, /<h2 id="compare-h">Compare NPHS1520<\/h2>/)
  assert.match(out, /<td>3<\/td><td>4<\/td>/)
  assert.doesNotMatch(out, /If you approve the Department value/, 'moved to the page explanation (8.2.41)')
  store.reviewConflict('CONF-3')
  out = page(store)
  assert.match(out, /data-compare="CONF-3"/)
})

test('the assistant proposal is a labelled draft with its evidence and a typo flag, and approves nothing', () => {
  const store = open()
  store.reviewConflict('CONF-3')
  const out = page(store)
  assert.match(out, /Assistant proposal \(draft\)/)
  assert.doesNotMatch(out, /It approves nothing and sends nothing/, 'the explanation moved to the About this page answer (8.2.41)')
  assert.match(out, /Proposed value: the Registrar value \(10\)\./)
  assert.match(out, /Check: 10 credits is unusually high\./)
  store.ask('Suggest a value')
  assert.match(store.getState().answer.lines.join(' '), /a reason you could give: Please confirm the Credits for SLOVAK0221/)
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
  assert.match(out, /NPHS1520 State and Local Framework for Emergency Preparedness: approved Registrar value \(3\), Oct 18, 2026, .*Reason: Matches the record we hold/)
  assert.match(out, /2 waiting\. 1 decided\./)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('an approved value closes the conflict for the gate; a conflict sent back stays open', () => {
  const store = open()
  store.decideConflicts(['CONF-1'], 'approve:Department submission', 'Department confirmed in writing', true)
  assert.match(page(store), /Back to Releases \(2\)/)
  store.decideConflicts(['CONF-2'], 'send-back', 'Please confirm the credits', true)
  assert.match(page(store), /Back to Releases \(2\)/)
  assert.match(page(store), /sent back, Oct 18, 2026/)
  store.navigate('releases')
  assert.match(page(store), /Gate not met: 2 open source conflicts, 0 allowed\./)
  store.navigate('publication-gate')
  assert.match(page(store), /Open source conflicts: 2 found, 0 allowed/)
})

test('a bulk decision needs one confirmation, covers only identical patterns and is recorded once per conflict', () => {
  const store = open()
  const out = page(store)
  assert.match(out, /data-bulk="credits\|1"/)
  assert.doesNotMatch(out, /have the same pattern/, 'the help line moved to the page explanation (8.2.41)')
  assert.match(out, /data-action="source-wizard-start" data-key="bulk:credits\|1">Decide these conflicts together</)
  assert.doesNotMatch(out.slice(out.indexOf('data-source-review')), /data-form="source-decision"|type="checkbox"|<textarea/, 'the decision forms are wizards now')
  assert.equal(store.decideConflicts(['CONF-1', 'CONF-2', 'CONF-3'], 'approve:Registrar import', 'Registrar import matches the program', false).code, 'CONFIRMATION_REQUIRED')
  assert.equal(store.getState().sourceDecisions.length, 0)
  const ledger = store.getState().ledger.length
  assert.deepEqual(store.decideConflicts(['CONF-1', 'CONF-2', 'CONF-3'], 'approve:Registrar import', 'Registrar import matches the program', true), { ok: true, decided: 3 })
  assert.equal(store.getState().ledger.length, ledger + 3)
  assert.equal(store.getState().sourceDecisions.length, 3)
  assert.match(page(store), /None waiting\./)
  assert.match(page(store), /Back to Releases</)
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
  assert.match(out, /3 en espera\./)
  assert.match(out, /Créditos: Valor del registrador 3; Valor del departamento 4/)
  assert.match(out, /Propuesta del asistente \(borrador\)/)
  assert.doesNotMatch(out, /\{|\[object|undefined|[ >](assist|decide|bulk|queue|compare)\.[a-z]/)
  assert.deepEqual(Object.keys(SOURCE_REVIEW_MESSAGES['es-US']).sort(), Object.keys(SOURCE_REVIEW_MESSAGES['en-US']).sort())
})
