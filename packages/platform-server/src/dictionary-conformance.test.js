import { createAtlasKeys } from './atlas-keys.js'
import { issueToken } from './auth.js'
import { credentialHash } from './auth-context.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { deliveredDictionary } from '@highered/customer-onboarding'
import { displayValue, resolveEntity, validateDictionary } from '../../../src/contracts/data-dictionary.js'
import { KNOWN_PLATFORM_ROLES } from './auth.js'
import { openPlatformStorage } from './storage-select.js'
import { UNPROTECTED_PERSONAL_DATA_EXCEPTIONS, validateForPublication } from './dictionary-store.js'

// Step 7.10.52 / guardrail G-038: the platform server enforces the data dictionary on persistence, access and display.
// This file is the conformance test. Persistence is checked by canary: write a distinctive personal value through each path
// that stores one, then look for it in every file the server wrote, outside local mode, where nothing personal may be in clear.

const b64 = (n) => Buffer.alloc(32, n).toString('base64')
const ENV = Object.freeze({
  PLATFORM_HOST: '0.0.0.0',
  HIGHERED_INSTITUTION_ID: 'conformance-college',
  HIGHERED_INSTITUTION_NAME: 'Conformance College',
  HIGHERED_RECORD_KEY: `rec-1:${b64(1)}`,
  HIGHERED_COLUMN_KEYS: JSON.stringify(Object.fromEntries(['student-aid', 'student-records', 'finances'].map((name, i) => [`vault://highered/column-keys/${name}`, `col-${i}:${b64(10 + i)}`]))),
  HIGHERED_HASH_PEPPERS: JSON.stringify({}),
})

const filesUnder = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(path.join(dir, entry.name)) : [path.join(dir, entry.name)]))
/** Every file under the data directory that holds `needle` in clear (as text or inside a JSON string). */
const filesHolding = (dir, needle) => filesUnder(dir).filter((file) => fs.readFileSync(file).includes(needle))

const sealed = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-conformance-'))
  const store = openPlatformStorage({ env: ENV, root: dir })
  const h = createHarness({ dir, assignments: [], apiOptions: { storage: store.storage } })
  return { dir, h, store }
}

const writers = [
  {
    name: 'a published student record (import store)',
    canaries: ['Zephyrina', 'Quillfeather', 'zeph.quill@canary.example', 'S9000001'],
    run: async (h) => {
      const row = { student_id: 'S9000001', first_name: 'Zephyrina', last_name: 'Quillfeather', email: 'zeph.quill@canary.example', program_code: 'CS', term_code: 'F26', status: 'active' }
      const load = async (entity, rows) => {
        const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
        assert.equal(staged.status, 201, JSON.stringify(staged.body))
        const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the registrar file.' } })
        assert.equal(done.status, 200, JSON.stringify(done.body))
      }
      await load('terms', [{ 'Term Code': 'F26', Name: 'Fall 2026', 'Start Date': '2026-08-24', 'End Date': '2026-12-18' }])
      await load('programs', [{ program_code: 'CS', title: 'Computer Science' }])
      await load('students', [row])
    },
  },
  {
    name: 'notification preferences (a person\'s contact address)',
    canaries: ['notify.canary@canary.example'],
    run: async (h) => { await h.call('student-1', 'PUT', '/v1/platform/notifications/preferences', { body: { channel: 'email', destination: 'notify.canary@canary.example' } }) },
  },
  {
    name: 'saved state (a person\'s own hand-off record)',
    canaries: ['Marigold Thistlewood'],
    run: async (h) => { await h.call('student-1', 'PUT', '/v1/platform/state/highered-student-portal-branding-v1', { body: { value: JSON.stringify({ motto: 'Marigold Thistlewood' }) } }) },
  },
  {
    name: 'the reason given for a cross-subject read (free text)',
    canaries: ['because Marigold Thistlewood asked'],
    run: async (h) => { await h.call('registrar-1', 'GET', '/v1/platform/profiles/student-1', { query: { context: 'transcript', accessReason: 'because Marigold Thistlewood asked' } }) },
  },
  {
    name: 'a person\'s profile: legal name from the record and a chosen name they enter',
    canaries: ['Orchidea Vanterpool-Legal', 'Pelagia Chosenname'],
    run: async (h) => {
      h.api.profiles.importRecord('student-1', { names: { legal: { full: 'Orchidea Vanterpool-Legal' } } }, { actor: { id: 'sis-import', kind: 'system' }, seedKind: 'student', expectedVersion: 0 })
      await h.call('student-1', 'PUT', '/v1/platform/profile', { body: { expectedVersion: 1, changes: { names: { chosen: { state: 'provided', value: 'Pelagia Chosenname' } } } } })
    },
  },
]

test('outside local mode no personal value a write path stores is readable in any file the server wrote', async (t) => {
  const { dir, h } = sealed()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const found = []
  for (const writer of writers) {
    await writer.run(h)
    for (const canary of writer.canaries) for (const file of filesHolding(dir, canary)) found.push(`${writer.name}: "${canary}" is in clear in ${path.relative(dir, file)}`)
  }
  assert.deepEqual(found, [])
})

test('the canary scan can see a value: a file with one is found', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-conformance-probe-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'a'))
  fs.writeFileSync(path.join(dir, 'a', 'x.json'), JSON.stringify({ name: 'Zephyrina' }))
  assert.deepEqual(filesHolding(dir, 'Zephyrina').map((file) => path.relative(dir, file)), [path.join('a', 'x.json')])
})

test('control: in local mode with no keys the same writes do leave their values in clear, so each writer really stores what it claims', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-conformance-local-'))
  const h = createHarness({ dir, assignments: [] })
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const silent = []
  for (const writer of writers) {
    await writer.run(h)
    const missing = writer.canaries.filter((canary) => filesHolding(dir, canary).length === 0)
    if (missing.length === writer.canaries.length) silent.push(`${writer.name}: none of its values reached any file even without protection, so the writer proves nothing`)
  }
  assert.deepEqual(silent, [])
})

// ---- recorded exceptions (G-038: a gap that is not closed is a dated, owned exception with a follow-up step) ------------------
export const EXCEPTIONS = Object.freeze([
  {
    id: 'unprotected-staff-directory-attributes',
    what: 'The delivered dictionary classes staff.role and staff.department as identity-class personal data and declares no protection for them, so the strict publication rule would refuse them.',
    attributes: ['staff.department', 'staff.role'],
    owner: 'customer-onboarding owner',
    recordedOn: '2026-12-07',
    reviewBy: '2027-03-07',
    followUp: '7.10.55',
  },
  {
    id: 'display-masks-on-module-reads',
    what: 'The masks the dictionary declares (80 attributes) are applied by revealRow, but the module read handlers shape published rows into their own views and do not call it, so the dictionary does not yet decide what a role sees on those reads. Access (role, consent, policy) is enforced on every read; the display mask is not.',
    owner: 'platform-server owner',
    recordedOn: '2026-12-07',
    reviewBy: '2027-03-07',
    followUp: '3.10.18',
  },
])

const planSteps = () => {
  const found = new Map()
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    if (typeof node.id === 'string' && /^\d+\.\d+\.\d+$/.test(node.id) && node.status) found.set(node.id, node)
    Object.values(node).forEach(walk)
  }
  walk(JSON.parse(fs.readFileSync(new URL('../../pmo/data/plan.json', import.meta.url), 'utf8')))
  return found
}

test('every recorded exception is dated, owned, reviewed within a year, and points at a follow-up step that is still open', () => {
  const steps = planSteps()
  for (const item of EXCEPTIONS) {
    assert.match(item.recordedOn, /^\d{4}-\d{2}-\d{2}$/, item.id)
    assert.match(item.reviewBy, /^\d{4}-\d{2}-\d{2}$/, item.id)
    assert.ok(Date.parse(item.reviewBy) - Date.parse(item.recordedOn) <= 366 * 864e5, `${item.id} is reviewed within a year`)
    assert.ok(item.owner && item.what.length > 60, item.id)
    const step = steps.get(item.followUp)
    assert.ok(step, `${item.id}: follow-up step ${item.followUp} is not in the plan`)
    assert.notEqual(step.status, 'complete', `${item.id}: ${item.followUp} is complete, so remove the exception`)
  }
  assert.equal(new Set(EXCEPTIONS.map((item) => item.id)).size, EXCEPTIONS.length)
})

test('no person identifier is readable in any file the server wrote, the audit ledger included (7.10.54)', async (t) => {
  const { dir, h } = sealed()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:guidance'] } })
  assert.deepEqual(filesHolding(dir, 'student-1').map((file) => path.relative(dir, file)), [])
  assert.ok(fs.readdirSync(path.join(dir, 'ledger')).length > 0, 'the ledger was written')
  assert.ok(!EXCEPTIONS.some((item) => item.id === 'ledger-person-identifiers'), 'the ledger exception is removed')
})

// ---- publication: personal data without a protection is refused ----------------------------------------------------------------

test('the delivered dictionary has no unprotected personal-data attribute except the recorded exception', () => {
  const dictionary = deliveredDictionary()
  const refused = validateDictionary(dictionary, { roles: KNOWN_PLATFORM_ROLES, allPersonalData: true }).errors.filter((item) => item.code === 'unprotected').map((item) => item.path).sort()
  const recorded = EXCEPTIONS.find((item) => item.id === 'unprotected-staff-directory-attributes').attributes
  assert.deepEqual(refused, recorded, 'the strict rule refuses exactly the attributes recorded as an exception')
  assert.deepEqual([...UNPROTECTED_PERSONAL_DATA_EXCEPTIONS], recorded, 'the publication check exempts exactly the recorded exception, no more')
  assert.equal(validateForPublication(dictionary, { roles: KNOWN_PLATFORM_ROLES }).ok, true, 'the delivered dictionary publishes')
  assert.deepEqual(validateDictionary(dictionary, { roles: KNOWN_PLATFORM_ROLES }).errors, [], 'the delivered dictionary is otherwise valid')
})

// ---- display: what a role is shown follows the dictionary ---------------------------------------------------------------------

test('for every personal-data attribute a role outside unmaskedFor is shown a mask, a listed role the value, and a hash never', () => {
  const dictionary = deliveredDictionary()
  let checked = 0
  for (const entity of dictionary.entities) {
    for (const attribute of resolveEntity(dictionary, entity.id).entity.attributes) {
      if (attribute.personalData !== true || !attribute.protection || attribute.protection.kind === 'none') continue
      const value = attribute.type === 'integer' ? 12345 : attribute.type === 'money' ? { minor: 12345, currency: 'USD' } : attribute.type === 'date' ? '2026-01-02' : attribute.type === 'email' ? 'someone@example.edu' : 'Distinctive Value 4242'
      const shown = displayValue(attribute, value, ['nobody-in-particular'])
      assert.notDeepEqual(shown, value, `${entity.id}.${attribute.name} shows its value to a role that may not see it`)
      for (const role of attribute.protection.unmaskedFor ?? attribute.protection.mask?.unmaskedFor ?? []) assert.deepEqual(displayValue(attribute, value, [role]), value, `${entity.id}.${attribute.name} for ${role}`)
      checked += 1
    }
  }
  assert.ok(checked >= 90, `only ${checked} protected personal-data attributes were checked`)
})

// ---- start-up: outside local mode the keys are required, and the storage areas are known -----------------------------------

test('outside local mode the server does not start without the record key or a column key the dictionary uses; in local mode it starts and says so', (t) => {
  const open = (env) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-conformance-start-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return openPlatformStorage({ env, root: dir }) }
  const { HIGHERED_RECORD_KEY, HIGHERED_COLUMN_KEYS, ...withoutRecord } = ENV
  assert.throws(() => open({ ...withoutRecord, HIGHERED_COLUMN_KEYS }), /RECORD|record key/i)
  const { HIGHERED_COLUMN_KEYS: _drop, ...withoutColumns } = ENV
  assert.throws(() => open({ ...withoutColumns, HIGHERED_COLUMN_KEYS: '{}' }), /column|HIGHERED_COLUMN_KEYS/i)
  assert.ok(open(ENV).protection.protected)
  const local = open({ HIGHERED_INSTITUTION_ID: 'conformance-college', HIGHERED_INSTITUTION_NAME: 'Conformance College' })
  assert.ok(local.encryption.warning || local.protection.warning, 'local mode keeps records in clear and says so')
})

test('the storage areas are exactly the ones this conformance test knows, so a new area fails closed until it is classified', (t) => {
  const { dir, store } = sealed()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const AREAS = { records: 'sealed with the record key, and its protected columns with the dictionary keys', ledger: 'sealed with the record key (7.10.54)', policy: 'policy documents: rules and versions, no personal data', institution: 'the institution binding: id and name of the college' }
  assert.deepEqual(Object.keys(store.storage).filter((key) => typeof store.storage[key] === 'object' && store.storage[key] !== null).sort(), Object.keys(AREAS).sort())
})


test('Atlas authentication metadata uses the sealed record store and never persists raw credentials', t => {
  const { dir, store } = sealed()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const issued = issueToken({ id: 'atlas-conformance-person', roles: ['institution-admin'] })
  createAtlasKeys({ storage: store.storage.records }).install({ ...issued.entry, credentialId: credentialHash('bearer', issued.token) })
  assert.deepEqual(filesHolding(dir, 'atlas-conformance-person'), [])
  assert.deepEqual(filesHolding(dir, issued.token), [])
  assert.ok(store.storage.records.getItem('atlas-admin-keys-v1').includes('atlas-conformance-person'), 'the authentication store can reopen its sealed metadata')
})
