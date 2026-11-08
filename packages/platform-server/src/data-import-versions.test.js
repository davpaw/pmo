import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createPlatformStorage } from './file-storage.js'
import { storedRetentionRecords } from './retention-storage.js'

const TERM = { 'Term Code': 'F26', Name: 'Fall 2026', 'Start Date': '2026-08-24', 'End Date': '2026-12-18' }
const stage = (h, who, entity, rows, extra = {}) => h.call(who, 'POST', '/v1/platform/imports', { body: { entity, rows, ...extra } })
const publish = (h, who, id) => h.call(who, 'POST', `/v1/platform/imports/${id}/publish`, { body: { rationale: 'Counts match the registrar file.' } })
const later = (h, ms) => { h.advance(ms); h.renewTokens() }
const load = async (h, entity, rows, extra) => {
  const staged = await stage(h, 'admin-1', entity, rows, extra)
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await publish(h, 'steward-1', staged.body.import.id)
  assert.equal(done.status, 200, JSON.stringify(done.body))
  return { batch: staged.body.import, decision: done.body.import.decision }
}

test('every published row is a version with its source, its load and its time, and a changed file adds versions rather than replacing them', async () => {
  const h = createHarness()
  const first = await load(h, 'terms', [TERM], { source: 'registrar export 2026-10-19' })
  assert.deepEqual([first.decision.created, first.decision.updated, first.decision.newVersions, first.decision.unchanged], [1, 0, 0, 0])
  const v1 = h.api.imports.versions.current('terms', 'F26')
  assert.deepEqual([v1.version, v1.lifecycle, v1.sourceSystem, v1.sourceRecordId, v1.loadId, v1.supersedes], [1, 'active', 'registrar export 2026-10-19', 'F26', first.batch.id, null])
  assert.match(v1.internalId, /^[0-9a-f-]{36}$/)
  assert.match(v1.createdAt, /^2026-10-18T/)

  later(h, 2 * 86400000)
  const second = await load(h, 'terms', [{ ...TERM, Name: 'Fall 2026 (revised)' }], { source: 'registrar export 2026-10-21' })
  assert.deepEqual([second.decision.created, second.decision.updated, second.decision.newVersions, second.decision.unchanged], [0, 1, 1, 0])
  const [old, now] = h.api.imports.versions.history('terms', 'F26')
  assert.equal(old.values.name, 'Fall 2026')
  assert.equal(old.lifecycle, 'superseded')
  assert.deepEqual([now.version, now.values.name, now.sourceSystem, now.loadId, now.supersedes], [2, 'Fall 2026 (revised)', 'registrar export 2026-10-21', second.batch.id, old.internalId])
  assert.equal(h.api.imports.versions.asOf('terms', 'F26', '2026-10-19').values.name, 'Fall 2026')
  assert.equal(h.api.imports.versions.asOf('terms', 'F26', '2026-10-20').values.name, 'Fall 2026 (revised)')
})

test('the old readers see exactly what they saw: the current rows, and a version that moves only when something changed', async () => {
  const h = createHarness()
  await load(h, 'terms', [TERM])
  const before = h.api.imports.datasetVersion('terms')
  assert.deepEqual(h.api.imports.datasetRows('terms').map((row) => row.name), ['Fall 2026'])
  const again = await load(h, 'terms', [TERM])
  assert.deepEqual([again.decision.updated, again.decision.newVersions, again.decision.unchanged], [1, 0, 1], 'a row sent again unchanged is still reported as updated by key, and adds no version')
  assert.equal(h.api.imports.datasetVersion('terms'), before, 'nothing changed, so what was derived from it is still good')
  assert.equal(h.api.imports.versions.history('terms', 'F26').length, 1)
  await load(h, 'terms', [{ ...TERM, Name: 'Fall 2026 (revised)' }])
  assert.notEqual(h.api.imports.datasetVersion('terms'), before)
  assert.deepEqual(h.api.imports.datasetRows('terms').map((row) => row.name), ['Fall 2026 (revised)'])
  assert.equal(h.api.imports.reconciliation().find((item) => item.entity === 'terms').publishedRows, 1)
})

test('a file with no declared source is recorded as an unspecified import, never as nothing', async () => {
  const h = createHarness()
  await load(h, 'terms', [TERM])
  assert.equal(h.api.imports.versions.current('terms', 'F26').sourceSystem, 'unspecified-import')
})

test('the audit trail names the record ids and versions a publish wrote, with no value and no key', async () => {
  const h = createHarness()
  await load(h, 'terms', [TERM])
  later(h, 86400000)
  await load(h, 'terms', [{ ...TERM, Name: 'Fall 2026 (revised)' }])
  const written = h.api.audit.entries().filter((entry) => entry.event?.type === 'record.versions.written')
  assert.equal(written.length, 2)
  assert.deepEqual(written.map((entry) => entry.event.payload.changes.map((change) => [change.action, change.version])), [[['created', 1]], [['changed', 2]]])
  assert.deepEqual(written.map((entry) => entry.event.actor), [{ kind: 'person', id: 'steward-1' }, { kind: 'person', id: 'steward-1' }])
  assert.doesNotMatch(JSON.stringify(h.api.audit.entries()), /Fall 2026|F26/)
})

test('every version survives a restart', async () => {
  const h = createHarness()
  await load(h, 'terms', [TERM])
  later(h, 86400000)
  await load(h, 'terms', [{ ...TERM, Name: 'Fall 2026 (revised)' }])
  const before = h.api.imports.versions.history('terms', 'F26')
  h.restart()
  assert.deepEqual(h.api.imports.versions.history('terms', 'F26'), before)
  assert.equal(h.api.imports.datasetRows('terms').length, 1)
})

test('a dataset published before this step still reads, gains the envelope on the first publish, and keeps every row', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-platform-'))
  fs.mkdirSync(path.join(dir, 'records'), { recursive: true })
  const legacy = {
    entity: 'terms', version: 2, updatedAt: '2026-09-01T08:00:00.000Z',
    rows: { F26: { term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }, S27: { term_code: 'S27', name: 'Spring 2027', start_date: '2027-01-10', end_date: '2027-05-10' } },
  }
  fs.writeFileSync(path.join(dir, 'records', 'dataset-terms-v1.json'), JSON.stringify(legacy))
  const h = createHarness({ dir })
  assert.deepEqual(h.api.imports.datasetRows('terms'), Object.values(legacy.rows))
  assert.equal(h.api.imports.datasetVersion('terms'), '2')
  assert.equal(h.api.imports.versions.stats('terms').enveloped, false)

  await load(h, 'terms', [{ ...TERM, Name: 'Fall 2026 (revised)' }], { source: 'registrar export' })
  const stored = JSON.parse(fs.readFileSync(path.join(dir, 'records', 'dataset-terms-v1.json'), 'utf8'))
  assert.equal(stored.version, 3)
  assert.deepEqual(Object.keys(stored.rows).sort(), ['F26', 'S27'])
  assert.deepEqual(stored.rows.S27, legacy.rows.S27)
  assert.equal(h.api.imports.versions.current('terms', 'S27').sourceSystem, 'legacy-load')
  assert.deepEqual(h.api.imports.versions.history('terms', 'F26').map((item) => [item.version, item.sourceSystem, item.values.name]), [[1, 'legacy-load', 'Fall 2026'], [2, 'registrar export', 'Fall 2026 (revised)']])
  h.restart()
  assert.equal(h.api.imports.versions.stats('terms').enveloped, true)
})

test('older versions are inventoried for retention with the current rows, and a folded-history note is not a record', async () => {
  const h = createHarness()
  await load(h, 'terms', [TERM])
  later(h, 86400000)
  await load(h, 'terms', [{ ...TERM, Name: 'Fall 2026 (revised)' }])
  const storage = createPlatformStorage({ root: h.dir })
  const inventory = storedRetentionRecords(storage).filter((item) => item.ruleId === 'datasets')
  assert.deepEqual(inventory.map((item) => item.id).sort(), ['dataset-terms-v1:F26', 'dataset-terms-v1:F26:v1'])
  const doc = JSON.parse(storage.records.getItem('dataset-terms-v1'))
  doc.envelope.history.F26.unshift({ compacted: true, count: 3, fromVersion: 1, toVersion: 3, at: doc.updatedAt })
  storage.records.setItem('dataset-terms-v1', JSON.stringify(doc))
  assert.equal(storedRetentionRecords(storage).filter((item) => item.ruleId === 'datasets').length, 2)
})
