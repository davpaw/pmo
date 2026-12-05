import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { createFileStorage, createPlatformStorage } from './file-storage.js'
import { createPlatformPostgresStorage } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'
import { StorageStartError, openPlatformStorage } from './storage-select.js'
import { createImportStore } from './data-import.js'
import { createHarness } from './test-harness.js'
import { RECORD_KEY_ENV } from './record-encryption.js'
import { deliveredDictionary } from '@highered/customer-onboarding'
import {
  COLUMN_KEYS_ENV, COLUMN_PREFIX, HASH_PEPPERS_ENV, HASH_PREFIX, createFieldProtector, createProtectedDatasetStorage, fieldProtectionPolicy, keyRefsOf,
  migrateDatasetProtection, protectionKeysFromEnvironment, revealRow,
} from './field-protection.js'
import { resolveEntity } from '../../../src/contracts/data-dictionary.js'

const STANDIN = new URL('./standin-driver.js', import.meta.url).href
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'highered-columns-'))
const keyText = (id) => `${id}:${randomBytes(32).toString('base64')}`
const PEPPER_REF = 'vault://test/peppers/aid'
const COLUMN_REF = 'vault://test/column-keys/aid'

/** A small dictionary: an award with an encrypted amount, a deterministic tax id for lookup and a hashed national id. */
const dictionary = () => ({
  version: 1, namespace: null, types: [], extensions: [],
  entities: [{
    id: 'aid_awards', kind: 'delivered', module: 'student-aid', workspace: 'money', title: 'Aid awards', description: 'Aid awarded to students.', status: 'approved', version: 1,
    owner: 'financial aid office', source: 'aid system', supply: 'import', holdsPersonalData: true, changesOverTime: true, businessKeys: ['award_id'],
    security: { encryptionAtRest: { required: true, keyRef: 'vault://test/at-rest/money' } },
    attributes: [
      { name: 'award_id', type: 'string', cardinality: 'one', description: 'The award id.', classification: 'restricted', personalData: true, protection: { kind: 'mask', mask: { rule: 'last-four', unmaskedFor: ['aid-director'] } } },
      { name: 'amount', type: 'money', unit: 'USD', cardinality: 'one', description: 'The amount.', classification: 'restricted', personalData: true, protection: { kind: 'encrypt', algorithm: 'AES-256-GCM', keyRef: COLUMN_REF, mask: { rule: 'full', unmaskedFor: ['aid-director'] } } },
      { name: 'tax_id', type: 'string', cardinality: 'optional', description: 'The tax id.', classification: 'restricted', personalData: true, protection: { kind: 'encrypt', algorithm: 'AES-256-SIV', deterministic: true, purpose: 'lookup', keyRef: COLUMN_REF } },
      { name: 'national_id', type: 'string', cardinality: 'optional', description: 'The national id.', classification: 'restricted', personalData: true, protection: { kind: 'hash', algorithm: 'HMAC-SHA-256', keyRef: PEPPER_REF, purpose: 'lookup' } },
    ],
  }],
})
const keysEnv = ({ columns = [keyText('c1')], peppers = [keyText('p1')] } = {}) => ({
  [COLUMN_KEYS_ENV]: JSON.stringify({ [COLUMN_REF]: columns.join(',') }),
  [HASH_PEPPERS_ENV]: JSON.stringify({ [PEPPER_REF]: peppers.join(',') }),
})
const protectorWith = (env) => createFieldProtector({ dictionary: dictionary(), ...protectionKeysFromEnvironment(env) })
const ROW = { award_id: 'AWD-2026-000123', amount: { minor: 450000, currency: 'USD' }, tax_id: '123-45-6789', national_id: 'N-998877' }

test('protected columns are sealed or hashed in the stored row and opened for server-side readers; hashes stay hashes', () => {
  const protector = protectorWith(keysEnv())
  const stored = protector.protectRow('aid_awards', ROW)
  assert.equal(stored.award_id, ROW.award_id, 'a masked key column is stored as it is')
  assert.ok(stored.amount.startsWith(`${COLUMN_PREFIX}c1:`))
  assert.ok(stored.national_id.startsWith(`${HASH_PREFIX}p1:`))
  assert.doesNotMatch(JSON.stringify(stored), /450000|123-45-6789|N-998877/)
  const opened = protector.openRow('aid_awards', stored)
  assert.deepEqual(opened.amount, ROW.amount)
  assert.equal(opened.tax_id, ROW.tax_id)
  assert.equal(opened.national_id, stored.national_id, 'a hash never turns back into the value')
  assert.equal(protector.matches('aid_awards', 'national_id', stored.national_id, 'N-998877'), true)
  assert.equal(protector.matches('aid_awards', 'national_id', stored.national_id, 'N-000000'), false)
  // Randomised columns differ on every write; the deterministic lookup column seals equal values alike.
  const again = protector.protectRow('aid_awards', ROW)
  assert.notEqual(again.amount, stored.amount)
  assert.equal(again.tax_id, stored.tax_id)
  assert.notEqual(protector.protectRow('aid_awards', { ...ROW, tax_id: '999-99-9999' }).tax_id, stored.tax_id)
  // A sealed value is bound to its column.
  assert.throws(() => protector.openRow('aid_awards', { ...stored, tax_id: stored.amount }), (error) => error.code === 'COLUMN_SEAL_BROKEN')
  assert.equal(protector.protectRow('aid_awards', stored).amount, stored.amount, 'protecting twice does not seal twice')
})

for (const [name, open] of [['file store', () => createFileStorage({ dir: tempDir() })], ['postgres', (t) => {
  const connection = createSyncConnection({ driver: STANDIN, config: { file: path.join(tempDir(), 'p.db') }, timeoutMs: 20_000 })
  t.after(() => connection.close())
  return createPlatformPostgresStorage({ connection, migrate: true }).records
}]]) {
  test(`${name}: a published dataset holds no protected value in clear, and the store reads it back`, (t) => {
    const inner = open(t)
    const protector = protectorWith(keysEnv())
    const storage = createProtectedDatasetStorage(inner, protector)
    const doc = { entity: 'aid_awards', version: 1, rows: { 'AWD-1': ROW }, envelope: { format: 1, records: {}, history: { 'AWD-1': [{ lifecycle: 'superseded', values: { ...ROW, amount: { minor: 1, currency: 'USD' } } }] } } }
    storage.setItem('dataset-aid-awards-v1', JSON.stringify(doc))
    const raw = inner.getItem('dataset-aid-awards-v1')
    assert.doesNotMatch(raw, /450000|123-45-6789|N-998877|"minor":1\b/)
    const back = JSON.parse(storage.getItem('dataset-aid-awards-v1'))
    assert.deepEqual(back.rows['AWD-1'].amount, ROW.amount)
    assert.deepEqual(back.envelope.history['AWD-1'][0].values.amount, { minor: 1, currency: 'USD' })
    storage.setItem('imports-v1', '[]')
    assert.equal(inner.getItem('imports-v1'), '[]', 'other keys pass through')
  })
}

test('rotating a column key re-seals without downtime; a retired pepper still matches; the migration is dry-run first and reversible', () => {
  const inner = createFileStorage({ dir: tempDir() })
  const first = keyText('c1')
  const pepper = keyText('p1')
  const v1 = protectorWith(keysEnv({ columns: [first], peppers: [pepper] }))
  // Existing data in clear, from before this step.
  inner.setItem('dataset-aid-awards-v1', JSON.stringify({ entity: 'aid_awards', version: 1, rows: { 'AWD-1': ROW, 'AWD-2': { ...ROW, award_id: 'AWD-2', amount: { minor: 5, currency: 'USD' } } } }))
  const before = inner.getItem('dataset-aid-awards-v1')
  const dry = migrateDatasetProtection(inner, v1)
  assert.equal(dry.dryRun, true)
  assert.equal(dry.protected, 6)
  assert.equal(inner.getItem('dataset-aid-awards-v1'), before, 'a dry run writes nothing')
  assert.equal(migrateDatasetProtection(inner, v1, { dryRun: false }).protected, 6)
  assert.doesNotMatch(inner.getItem('dataset-aid-awards-v1'), /450000|123-45-6789|N-998877/)

  // Rotate the column key: the new key seals, the old one still opens until the re-seal finishes.
  const v2 = protectorWith(keysEnv({ columns: [keyText('c2'), first], peppers: [keyText('p2'), pepper] }))
  const view = createProtectedDatasetStorage(inner, v2)
  assert.deepEqual(JSON.parse(view.getItem('dataset-aid-awards-v1')).rows['AWD-1'].amount, ROW.amount)
  const rotated = migrateDatasetProtection(inner, v2, { dryRun: false })
  assert.equal(rotated.resealed, 4)
  const raw = JSON.parse(inner.getItem('dataset-aid-awards-v1'))
  assert.ok(raw.rows['AWD-1'].amount.startsWith(`${COLUMN_PREFIX}c2:`))
  assert.ok(raw.rows['AWD-1'].national_id.startsWith(`${HASH_PREFIX}p1:`), 'a hash cannot be recomputed without the value, so it stays under its pepper')
  assert.equal(v2.matches('aid_awards', 'national_id', raw.rows['AWD-1'].national_id, 'N-998877'), true, 'the retired pepper still matches')

  // The way back: sealed columns are written in clear again; hashes are counted as irreversible.
  const reverse = migrateDatasetProtection(inner, v2, { dryRun: false, reverse: true })
  assert.equal(reverse.irreversible, 2)
  assert.deepEqual(JSON.parse(inner.getItem('dataset-aid-awards-v1')).rows['AWD-1'].amount, ROW.amount)
})

test('the import store publishes protected columns sealed, and its server-side readers see the values', () => {
  const dir = tempDir()
  const dictionary2 = deliveredDictionary()
  const refs = keyRefsOf(dictionary2)
  assert.ok(refs.columns.length > 0)
  const protector = createFieldProtector({ dictionary: dictionary2, columnKeys: new Map(refs.columns.map((ref) => [ref, [{ id: 'c1', key: randomBytes(32) }]])) })
  const storage = createProtectedDatasetStorage(createPlatformStorage({ root: dir }).records, protector)
  storage.setItem('dataset-charges-v1', JSON.stringify({ entity: 'charges', version: 1, rows: { k: { student_id: 'S1', term_code: '2026FA', amount: '1250.00', description: 'Tuition, fall' } } }))
  const raw = fs.readFileSync(path.join(dir, 'records', 'dataset-charges-v1.json'), 'utf8')
  assert.doesNotMatch(raw, /1250\.00|Tuition/)
  assert.equal(JSON.parse(storage.getItem('dataset-charges-v1')).rows.k.amount, '1250.00')
  const imports = createImportStore({ storage, audit: { append() {} } })
  assert.equal(imports.datasetRows('charges')[0].description, 'Tuition, fall')
})

test('outside local mode every key reference the dictionary uses needs its key; local mode warns', () => {
  assert.deepEqual(fieldProtectionPolicy({ dictionary: dictionary(), env: keysEnv() }).missing, [])
  const local = fieldProtectionPolicy({ dictionary: dictionary(), env: {} })
  assert.deepEqual(local.missing, [COLUMN_REF, PEPPER_REF])
  assert.match(local.warning, /in clear/)
  const production = fieldProtectionPolicy({ dictionary: dictionary(), env: { NODE_ENV: 'production' } })
  assert.match(production.problems[0], /missing: vault:\/\/test\/column-keys\/aid, vault:\/\/test\/peppers\/aid/)
  assert.throws(() => protectionKeysFromEnvironment({ [COLUMN_KEYS_ENV]: '{"not-a-ref":"c1:abc"}' }), /key references/)
  const leaked = randomBytes(32).toString('base64')
  assert.throws(() => protectionKeysFromEnvironment({ [COLUMN_KEYS_ENV]: JSON.stringify({ [COLUMN_REF]: `c1:${leaked.slice(0, 20)}` }) }), (error) => !error.message.includes(leaked.slice(0, 20)))
})

test('revealRow masks for readers without an unmask role and audits unmasked reads by attribute name only', () => {
  const resolved = resolveEntity(dictionary(), 'aid_awards').entity
  const events = []
  const audit = { append: ({ event }) => events.push(event) }
  const masked = revealRow(resolved, ROW, { roles: ['student-accounts'], actor: { kind: 'person', id: 'acct-1' }, audit })
  assert.equal(masked.row.amount, '****')
  assert.equal(masked.row.award_id, '****0123')
  assert.equal(masked.row.national_id, '****')
  assert.deepEqual(masked.unmasked, [])
  assert.equal(events.length, 0)
  const shown = revealRow(resolved, ROW, { roles: ['aid-director'], actor: { kind: 'person', id: 'dir-1' }, audit })
  assert.deepEqual(shown.row.amount, ROW.amount)
  assert.deepEqual(shown.unmasked, ['amount', 'award_id'])
  assert.equal(events[0].type, 'dictionary.unmasked_read')
  assert.deepEqual(events[0].payload.attributes, ['amount', 'award_id'])
  assert.doesNotMatch(JSON.stringify(events), /450000|AWD-2026|N-998877/)
})

test('the platform store applies the protections at start: clear datasets are sealed, and a production start needs the keys', () => {
  const dir = tempDir()
  const refs = keyRefsOf(deliveredDictionary())
  const plain = createPlatformStorage({ root: dir })
  plain.records.setItem('dataset-charges-v1', JSON.stringify({ entity: 'charges', version: 1, rows: { k: { student_id: 'S1', term_code: '2026FA', amount: '1250.00', description: 'Tuition, fall' } } }))
  const columnKeys = JSON.stringify(Object.fromEntries(refs.columns.map((ref) => [ref, keyText('c1')])))
  const env = { [RECORD_KEY_ENV]: keyText('r1'), [COLUMN_KEYS_ENV]: columnKeys }
  const opened = openPlatformStorage({ env, root: dir })
  assert.equal(opened.protection.protected, true)
  assert.ok(opened.protection.migration.protected >= 2)
  assert.equal(JSON.parse(opened.storage.records.getItem('dataset-charges-v1')).rows.k.description, 'Tuition, fall')
  // The file is sealed by the record key, and inside it the columns are sealed by their column key.
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'records', 'dataset-charges-v1.json'), 'utf8'), /Tuition|1250/)
  // Without the column keys, a store with sealed columns does not start.
  assert.throws(() => openPlatformStorage({ env: { [RECORD_KEY_ENV]: env[RECORD_KEY_ENV] }, root: dir }), (error) => error instanceof StorageStartError && /column keys/.test(error.message))
  assert.throws(() => openPlatformStorage({ env: { NODE_ENV: 'production', HIGHERED_INSTITUTION_ID: 'column-test-college', HIGHERED_INSTITUTION_NAME: 'Column Test College', [RECORD_KEY_ENV]: keyText('r9') }, root: tempDir() }), (error) => error instanceof StorageStartError && error.message.includes(COLUMN_KEYS_ENV))
  // A local start with no keys and nothing sealed is unchanged.
  assert.equal(openPlatformStorage({ env: {}, root: tempDir() }).protection.protected, false)
})

