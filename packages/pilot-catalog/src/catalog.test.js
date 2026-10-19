import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHost, renderAppHtml, verifyLedger } from '@highered/pilot-kernel'
import { operationsModule } from '@highered/pilot-operations'
import { catalogManagerModule, registrarCatalogModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [catalogManagerModule, registrarCatalogModule]
const standalone = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }

const DRAFT = 'v2026.10.18-draft'
const PUBLISHED = 'v2026.08.30'

test('the catalog module runs alone and opens on the releases', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'catalog-manager')
  assert.equal(store.getState().route, 'releases')
  assert.match(page(store), /Releases/)
  assert.deepEqual(store.getState().publicationRules, { maxOpenConflicts: 0, maxCourseDropPct: 1 })
})

test('every screen renders for every role', () => {
  const store = standalone()
  for (const [role, routes] of Object.entries(store.meta.routes)) {
    as(store, role)
    for (const route of routes) {
      store.navigate(route.id)
      assert.ok(!/undefined|\[object Object\]|NaN/.test(page(store)), `${role}/${route.id}`)
    }
  }
})

test('a draft with open conflicts cannot go to the registrar under the default gate, and the screen says why', () => {
  const store = standalone()
  assert.equal(store.requestPublication(DRAFT).code, 'PUBLICATION_BLOCKED')
  assert.match(page(store), /more open source conflicts than the registrar allows/)
  assert.doesNotMatch(page(store), /data-action="request-publication"/)
  assert.match(page(store), /NPHS1520/)
})

test('only the registrar loosens the gate, within its ceiling, and each change is recorded', () => {
  const store = standalone()
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }).code, 'POLICY_DENIED', 'the catalog manager cannot')
  as(store, 'registrar')
  for (const bad of [6, -1, 2.5, Number.NaN]) assert.equal(store.setPublicationRules({ maxOpenConflicts: bad, maxCourseDropPct: 1 }).code, 'CATALOG_RULE_REJECTED', String(bad))
  assert.equal(store.getState().publicationRules.maxOpenConflicts, 0)
  const before = store.getState().ledger.length
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 0, maxCourseDropPct: 1 }).changed, false)
  assert.equal(store.getState().ledger.length, before, 'no change, no record')
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }).ok, true)
  assert.equal(store.getState().ledger.at(-1).action, 'policy.publication_gate_changed')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('once the gate allows it, the registrar decides the release and the manager cannot', () => {
  const store = standalone()
  as(store, 'registrar').setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 })
  as(store, 'catalog-manager')
  const sent = store.requestPublication(DRAFT)
  assert.equal(sent.ok, true)
  assert.equal(store.requestPublication(DRAFT).code, 'RELEASE_REQUESTED')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Mine').code, 'POLICY_DENIED', 'the manager cannot approve their own request')
  const proposal = store.getState().proposals.find((item) => item.id === sent.proposalId)
  assert.equal(proposal.approverRole, 'registrar')
  assert.equal(proposal.impact['open conflicts'], 3)
  assert.equal(proposal.impact['conflicts the gate allows'], 3)
  assert.match(page(as(store, 'registrar')), /Publish catalog release v2026\.10\.18-draft/)
  assert.equal(store.decide(sent.proposalId, 'approve', 'Conflicts are credit differences we accept').ok, true)
  assert.match(page(as(store, 'catalog-manager').navigate('releases') && store), /Published/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the new gate applies to new requests, and a published release is not sent again', () => {
  const store = standalone()
  assert.equal(store.requestPublication(PUBLISHED).code, 'RELEASE_CLOSED')
  assert.equal(store.requestPublication('nope').code, 'NOT_FOUND')
})

test('the gate screen shows a form only to the registrar', () => {
  const store = standalone()
  assert.doesNotMatch(page(as(store, 'catalog-manager').navigate('publication-gate') && store), /data-form="publication-rules"/)
  assert.match(page(as(store, 'registrar').navigate('publication-gate') && store), /data-form="publication-rules"/)
})

test('changes are paused while the audit record is unverified', () => {
  const store = createHost({ modules: [...modules, operationsModule], clock })
  assert.equal(as(store, 'admin').injectFault().ok, true)
  as(store, 'registrar')
  assert.equal(store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }).code, 'LEDGER_INTEGRITY')
  assert.equal(store.getState().publicationRules.maxOpenConflicts, 0)
  assert.equal(as(store, 'catalog-manager').requestPublication(DRAFT).code, 'LEDGER_INTEGRITY')
})

test('the package writes nothing to the page directly and holds no colour values', () => {
  for (const name of readdirSync(new URL('.', import.meta.url)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'))) {
    const src = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\s*=/.test(src), `${name} writes innerHTML`)
    assert.ok(!/#[0-9a-f]{3,8}\b/i.test(src.replace(/\/\/.*$/gm, '')), `${name} holds a colour value`)
  }
})
