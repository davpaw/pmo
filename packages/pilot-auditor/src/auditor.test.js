import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/pilot-kernel'
import { RETENTION, auditorModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [auditorModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the auditor module runs alone and opens on the audit screen', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'auditor')
  assert.equal(store.getState().route, 'audit')
  assert.deepEqual(store.meta.routes.auditor.map((route) => route.id), ['audit'])
  assert.match(page(store), /Verify chain|Verify the chain|verify-ledger/)
})

test('verifying the chain records the result and shows it', () => {
  const store = standalone()
  assert.equal(store.getState().verification, null)
  const result = store.verifyLedger()
  assert.equal(result.ok, true)
  assert.equal(store.getState().verification.ok, true)
  assert.match(page(store), /Chain intact/)
})

test('the ledger filter narrows what is listed and rejects unknown filters', () => {
  const store = standalone()
  assert.equal(store.setAuditFilter('nonsense').code, 'UNKNOWN_FILTER')
  assert.equal(store.setAuditFilter('all').ok, true)
  assert.equal(store.getState().auditFilter, 'all')
})

test('the retention preview deletes nothing and hides restricted datasets', () => {
  const store = standalone()
  const ledgerBefore = store.getState().ledger.length
  assert.equal(store.previewRetention().ok, true)
  const preview = store.getState().retentionPreview
  assert.equal(preview.items.length, RETENTION.length)
  assert.equal(store.getState().ledger.length, ledgerBefore)
  const html = page(store)
  assert.match(html, /Not visible/)
})

test('the auditor reads but cannot change the platform or policy', () => {
  const store = standalone()
  assert.equal(store.injectFault().code, 'POLICY_DENIED')
  assert.equal(store.recover('because').code, 'POLICY_DENIED')
  assert.equal(store.can('platform.recover'), false)
  assert.equal(store.createDraft, undefined)
  assert.equal(store.decide, undefined)
})

test('the assistant opens the audit screen and nothing else', () => {
  const store = standalone()
  store.ask('Verify the ledger')
  assert.equal(store.getState().answer.action.route, 'audit')
  store.ask('Show the forecast')
  assert.equal(store.getState().answer.title, 'Try asking for a screen')
})
