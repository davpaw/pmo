import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { catalogManagerModule, registrarCatalogModule } from './index.js'
import { rangeProblems } from './data.js'
import { GATE_MESSAGES } from './gate-copy.js'

// Step 8.15.14: the registrar's Publication gate shows the current limits with who changed them and when, defines a source conflict,
// shows an inline reason before Save, and answers what-would-happen from the catalog records without changing anything.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'registrar') => { const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], clock, preferences }); store.setRole(role); store.navigate('publication-gate'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the screen shows the current limits, who changed them and when, and defines a source conflict', () => {
  const store = open()
  let out = page(store)
  assert.match(out, /<h1 id="gate-h">Publication gate<\/h1>/)
  assert.match(out, /no more than 0 open source conflicts and removes no more than 1% of the published courses/)
  assert.match(out, /Still the starting setting/)
  assert.match(out, /The limits have not been changed/)
  assert.match(out, /A source conflict is a course fact, such as its credits/)
  assert.match(out, /A draft over a limit cannot go to the registrar/)
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 2 }).ok, true)
  out = page(store)
  assert.match(out, /Last set Oct 18, 2026 by /)
  assert.match(out, /Oct 18, 2026: .* set 3 open source conflicts and 2% of the published courses\./)
  assert.match(out, /no more than 3 open source conflicts and removes no more than 2%/)
  assert.doesNotMatch(out, /When a draft may come to you/)
})

test('a value above the ceiling or not a whole number shows an inline reason before Save, and nothing is saved', () => {
  const store = open()
  assert.deepEqual(rangeProblems({ maxOpenConflicts: '9', maxCourseDropPct: '1.5' }), { maxOpenConflicts: 'ceiling', maxCourseDropPct: 'whole' })
  assert.equal(store.checkPublicationRules({ maxOpenConflicts: '9', maxCourseDropPct: '' }).ok, false)
  let out = page(store)
  assert.match(out, /data-error="maxOpenConflicts">9 is more than the platform allows\. The most is 5 open source conflicts\./)
  assert.match(out, /data-error="maxCourseDropPct">Enter a whole number of zero or more\./)
  assert.match(out, /id="rule-conflicts"[^>]*aria-describedby="rule-conflicts-range rule-conflicts-error"[^>]*aria-invalid="true"/)
  assert.match(out, /A whole number from 0 to 5\./)
  assert.deepEqual(store.getState().publicationRules, { maxOpenConflicts: 0, maxCourseDropPct: 1 })
  assert.equal(store.getState().ledger.some((entry) => entry.action === 'policy.publication_gate_changed'), false)
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 9 }).code, 'CATALOG_RULE_REJECTED')
  out = page(store)
  assert.match(out, /9 is more than the platform allows/)
  assert.deepEqual(store.getState().publicationRules, { maxOpenConflicts: 0, maxCourseDropPct: 1 })
  store.checkPublicationRules({ maxOpenConflicts: '2', maxCourseDropPct: '1' }, { confirmMissing: true })
  assert.match(page(store), /data-error="confirm">Confirm before you save\./)
})

test('the what-would-happen answer cites the catalog records, proposes a value as a draft and changes nothing', () => {
  const store = open()
  const before = JSON.stringify([store.getState().publicationRules, store.getState().ledger])
  let out = page(store)
  assert.match(out, /1 draft is held back at the present limits, covering 2,448 courses\./)
  assert.match(out, /Type values and choose Check these values/)
  assert.match(out, /Assistant proposal \(draft\): allow 3 open source conflicts\. It is the smallest limit under which draft v2026\.10\.18-draft passes the conflict check\. You decide and confirm\./)
  store.checkPublicationRules({ maxOpenConflicts: '3', maxCourseDropPct: '1' })
  out = page(store)
  assert.match(out, /Draft v2026\.10\.18-draft has 3 open source conflicts and removes 0 of 2,448 published courses \(0%\)\. With 3 conflicts and 1% allowed, it would pass the gate\./)
  assert.match(out, /From the catalog records for release v2026\.10\.18-draft, v2026\.08\.30\./)
  store.checkPublicationRules({ maxOpenConflicts: '2', maxCourseDropPct: '1' })
  assert.match(page(store), /With 2 conflicts and 1% allowed, it would be held back\./)
  assert.match(page(store), /Nothing has been changed\. These values apply only after you confirm and save\./)
  assert.equal(JSON.stringify([store.getState().publicationRules, store.getState().ledger]), before)
  assert.equal(store.checkPublicationRules({ maxOpenConflicts: '3', maxCourseDropPct: '1' }).ok, true)
})

test('only the registrar checks or saves, the manager sees the limits and no form, and the ledger stays intact', () => {
  const manager = open(undefined, 'catalog-manager')
  assert.equal(manager.checkPublicationRules({ maxOpenConflicts: '1', maxCourseDropPct: '1' }).code, 'POLICY_DENIED')
  const out = page(manager)
  assert.match(out, /A source conflict is a course fact/)
  assert.doesNotMatch(out, /data-form="publication-rules"|data-gate-preview/)
  const store = open()
  store.checkPublicationRules({ maxOpenConflicts: '4', maxCourseDropPct: '1' })
  store.setRole('catalog-manager'); assert.equal(store.getState().gateCheck, null, 'a typed check does not carry to another person')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the screen reads in Spanish, and the messages match key for key', () => {
  const store = open({ language: 'es-US', locale: 'es-US' })
  store.checkPublicationRules({ maxOpenConflicts: '9', maxCourseDropPct: '1' })
  const out = page(store)
  assert.match(out, /Puerta de publicación/)
  assert.match(out, /Un conflicto de fuentes es un dato de un curso/)
  assert.match(out, /9 es más de lo que permite la plataforma\. Lo máximo es 5 conflictos de fuentes abiertos\./)
  assert.match(out, /Propuesta del asistente \(borrador\)/)
  assert.doesNotMatch(out, /\{|\[object|undefined|[ >](registrar|error|preview|define|current|history)\.[a-zA-Z]/)
  assert.deepEqual(Object.keys(GATE_MESSAGES['es-US']).sort(), Object.keys(GATE_MESSAGES['en-US']).sort())
  assert.doesNotMatch(readFileSync(new URL('./gate-view.js', import.meta.url), 'utf8'), /#[0-9a-fA-F]{3,8}\b/)
})
