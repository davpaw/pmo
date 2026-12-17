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
  assert.match(out, /Allowed: 0 open conflicts, 1% courses removed\./)
  assert.match(out, /Starting setting, unchanged/)
  assert.match(out, /No changes yet\./)
  assert.doesNotMatch(out, /A source conflict is a course fact/, 'the definition moved to the page explanation (8.2.41)')
  store.ask('About this page')
  assert.match(page(store), /A source conflict is a course fact, such as credits, that two sources give differently\. A draft over a limit cannot go\./)
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 2 }).ok, true)
  out = page(store)
  assert.match(out, /Last set Oct 18, 2026 by /)
  assert.match(out, /Oct 18, 2026: .* set 3 conflicts, 2% drop\./)
  assert.match(out, /Allowed: 3 open conflicts, 2% courses removed\./)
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
  assert.match(out, /1 draft held, 2,448 courses\./)
  assert.match(out, /Type values, then Check\./)
  assert.match(out, /Assistant draft: allow 3 conflicts for v2026\.10\.18-draft\./)
  store.checkPublicationRules({ maxOpenConflicts: '3', maxCourseDropPct: '1' })
  out = page(store)
  assert.match(out, /v2026\.10\.18-draft would pass: 3 conflicts, 0% removed\./)
  assert.match(out, /From catalog records: v2026\.10\.18-draft, v2026\.08\.30\./)
  store.checkPublicationRules({ maxOpenConflicts: '2', maxCourseDropPct: '1' })
  assert.match(page(store), /v2026\.10\.18-draft would be held: 3 conflicts, 0% removed\./)
  assert.match(page(store), /Not saved yet\./)
  assert.equal(JSON.stringify([store.getState().publicationRules, store.getState().ledger]), before)
  assert.equal(store.checkPublicationRules({ maxOpenConflicts: '3', maxCourseDropPct: '1' }).ok, true)
})

test('only the registrar checks or saves, the manager sees the limits and no form, and the ledger stays intact', () => {
  const manager = open(undefined, 'catalog-manager')
  assert.equal(manager.checkPublicationRules({ maxOpenConflicts: '1', maxCourseDropPct: '1' }).code, 'POLICY_DENIED')
  const out = page(manager)
  assert.match(out, /Allowed: 0 open conflicts/)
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
  assert.match(out, /Ajuste inicial, sin cambios/)
  store.ask('Acerca de esta página')
  assert.match(page(store), /Un conflicto de fuentes es un dato de un curso, como los créditos, que dos fuentes indican distinto/)
  assert.match(out, /9 es más de lo que permite la plataforma\. Lo máximo es 5 conflictos de fuentes abiertos\./)
  assert.match(out, /Borrador del asistente: permitir 3 conflictos para v2026\.10\.18-draft\./)
  assert.doesNotMatch(out, /\{|\[object|undefined|[ >](registrar|error|preview|define|current|history)\.[a-zA-Z]/)
  assert.deepEqual(Object.keys(GATE_MESSAGES['es-US']).sort(), Object.keys(GATE_MESSAGES['en-US']).sort())
  assert.doesNotMatch(readFileSync(new URL('./gate-view.js', import.meta.url), 'utf8'), /#[0-9a-fA-F]{3,8}\b/)
})
