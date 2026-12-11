import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { catalogManagerModule, registrarCatalogModule } from './index.js'
import { GATE_MESSAGES } from './gate-copy.js'

// Step 8.15.11: the Publication gate shows each draft against both rules with a link to the fix, and a confirmed exception request goes to the registrar.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => { const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], clock, preferences }); store.navigate('publication-gate'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const DRAFT = 'v2026.10.18-draft'

test('each rule shows the draft result and its numbers, with a link to the fix', () => {
  const out = page(open())
  assert.match(out, new RegExp(`Draft ${DRAFT}`))
  assert.match(out, /Open source conflicts: \d+ found, 0 allowed/)
  assert.match(out, /Fails/)
  assert.match(out, /data-action="navigate" data-route="source-review">Fix this in Source review/)
  assert.match(out, /Published courses removed: \d+ of [\d,]+ \([\d.]+%\), 1% allowed/)
})

test('the wording uses one verb and one name for conflicts', () => {
  const out = page(open())
  assert.match(out, /When a draft may go to the registrar/)
  assert.match(out, /removes no more than 1% of the published courses/)
  assert.doesNotMatch(out, /come to the registrar|lose up to/)
  assert.match(out, /Still the starting setting/)
})

test('the registrar’s change shows when and by whom, and the manager still has no form', () => {
  const store = open()
  store.setRole('registrar'); store.navigate('publication-gate')
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 5, maxCourseDropPct: 1 }).ok, true)
  store.setRole('catalog-manager'); store.navigate('publication-gate')
  const out = page(store)
  assert.match(out, /Last set Oct 18, 2026 by /)
  assert.doesNotMatch(out, /data-form="publication-rules"/)
  assert.match(out, /Open source conflicts: \d+ found, 5 allowed/)
})

test('an exception request needs a failing draft, a confirmation and text, and the manager cannot change the gate', () => {
  const store = open()
  assert.match(page(store), /data-form="gate-exception"/)
  assert.match(page(store), /id="gate-exception-note" name="note" required/)
  assert.equal(store.requestGateException(DRAFT, 'Please allow it', false).code, 'CONFIRMATION_REQUIRED')
  assert.equal(store.requestGateException(DRAFT, ' ', true).code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.requestGateException('missing', 'Please', true).code, 'NOT_FOUND')
  assert.equal(store.getState().proposals.filter((p) => p.kind === 'catalog-gate-exception').length, 0)
  assert.equal(store.requestGateException(DRAFT, 'Please allow it, the conflicts are cosmetic', true).ok, true)
  const proposal = store.getState().proposals.find((p) => p.kind === 'catalog-gate-exception')
  assert.equal(proposal.approverRole, 'registrar')
  assert.equal(store.requestGateException(DRAFT, 'Again', true).code, 'RELEASE_REQUESTED')
  assert.match(page(store), /is with the registrar/)
  assert.deepEqual(store.getState().publicationRules, { maxOpenConflicts: 0, maxCourseDropPct: 1 })
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 9 }).code, 'POLICY_DENIED')
  store.setRole('registrar')
  assert.equal(store.requestGateException(DRAFT, 'x y z', true).code, 'POLICY_DENIED')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the screen reads in Spanish with locale numbers and every message present', () => {
  const out = page(open({ language: 'es-US', locale: 'es-ES' }))
  assert.match(out, /Puerta de publicación/)
  assert.match(out, /Cuándo un borrador puede pasar al registrador/)
  assert.doesNotMatch(out, /status\.|manager\.|exception\./)
  assert.deepEqual(Object.keys(GATE_MESSAGES['es-US']).sort(), Object.keys(GATE_MESSAGES['en-US']).sort())
})
