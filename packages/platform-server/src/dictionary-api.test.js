import fs, { rmSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'

const attr = name => ({ name, type: 'string', cardinality: 'one', description: 'A definition field.', classification: 'public', personalData: false, authority: 'college', retention: 'P7Y' })
const entity = (id = 'person', kind = 'delivered') => ({ id, kind, module: 'people', workspace: 'people', title: 'Person definition', description: 'Describes the person record.', status: 'approved', version: 1, owner: 'registrar', source: 'college', supply: 'import', holdsPersonalData: false, changesOverTime: true, businessKeys: ['person_id'], attributes: [attr('person_id')] })
const seed = h => h.api.dictionary.store.load({ version: 1, namespace: 'x_test_', types: [], extensions: [], entities: [entity()] })
const body = () => ({ requestId: 'request-0001', expectedVersion: 1, kind: 'extension', definition: { id: 'x_test_extension', target: 'person', attributes: [{ ...attr('x_test_note'), cardinality: 'optional' }] } })

test('definition routes deny other roles and report unpublished data honestly', async t => {
  const h = createHarness(); t.after(() => rmSync(h.dir, { recursive: true, force: true }))
  for (const actor of ['student-1', 'advisor-1', 'auditor-1']) assert.equal((await h.call(actor, 'GET', '/v1/platform/dictionary')).status, 403)
  const missing = await h.call('steward-1', 'GET', '/v1/platform/dictionary')
  assert.equal(missing.body.data.notLoaded, true)
  seed(h)
  const listing = await h.call('steward-1', 'GET', '/v1/platform/dictionary')
  assert.equal(listing.body.data.version, 1)
  assert.equal(listing.body.data.entities[0].id, 'person')
  const detail = await h.call('admin-1', 'GET', '/v1/platform/dictionary/entities/person')
  assert.equal(detail.body.data.entity.attributes[0].name, 'person_id')
  assert.ok(detail.body.data.entity.attributes[0].origin)
})

test('drafts persist, replay once and never apply the candidate; stale versions and record data are refused', async t => {
  const h = createHarness(); t.after(() => rmSync(h.dir, { recursive: true, force: true })); seed(h)
  const input = body()
  const first = await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: input })
  assert.equal(first.status, 201, JSON.stringify(first.body))
  assert.equal(first.body.draft.applied, false)
  assert.equal(first.body.draft.compatibility.level, 'additive')
  h.restart()
  const replay = await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: input })
  assert.equal(replay.status, 200)
  assert.equal(replay.body.draft.id, first.body.draft.id)
  assert.equal(h.api.dictionary.store.resolve('person').entity.attributes.length, 1)
  const rows = await h.call('admin-1', 'GET', '/v1/platform/dictionary/drafts')
  assert.equal(rows.body.drafts.length, 1)
  assert.equal((await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: { ...input, expectedVersion: 0, requestId: 'stale-0001' } })).status, 409)
  assert.equal((await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: { ...input, definition: { ...input.definition, records: [{ name: 'private-record-value' }] } } })).status, 400)
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/dictionary/drafts', { body: input })).status, 403)
  assert.doesNotMatch(JSON.stringify(h.api.audit.entries()), /private-record-value|definition field/)
  assert.equal(h.api.audit.entries().filter(row => row.event.type === 'dictionary.draft_requested').length, 1)
})

test('a request id cannot be reused for another definition and classification cannot be weakened', async t => {
  const h = createHarness(); t.after(() => rmSync(h.dir, { recursive: true, force: true })); seed(h)
  const input = body()
  assert.equal((await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: input })).status, 201)
  const changed = structuredClone(input); changed.definition.attributes[0].description = 'Changed description.'
  assert.equal((await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: changed })).body.error.code, 'DICTIONARY_REQUEST_CONFLICT')
  const invalid = body(); invalid.requestId = 'invalid-0001'; invalid.definition.attributes[0].classification = 'unclassified'
  assert.equal((await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: invalid })).status, 400)
})

test('a failed draft write never reports success or applies a schema', async t => {
  const h = createHarness({ fsImpl: { ...fs, openSync(file, flags, ...args) {
    if (String(file).includes('dictionary-drafts-v1') && flags === 'w') throw Object.assign(new Error('disk unavailable'), { code: 'EIO' })
    return fs.openSync(file, flags, ...args)
  } } }); t.after(() => rmSync(h.dir, { recursive: true, force: true })); seed(h)
  const result = await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: body() })
  assert.equal(result.status, 503)
  assert.equal(result.body.error.code, 'STORAGE_UNAVAILABLE')
  assert.equal(h.api.dictionary.store.resolve('person').entity.attributes.length, 1)
})

test('institution and descendant drafts are validated without publishing either definition', async t => {
  const h = createHarness(); t.after(() => rmSync(h.dir, { recursive: true, force: true })); seed(h)
  const institution = { ...entity('x_test_record', 'institution'), businessKeys: ['x_test_id'], attributes: [attr('x_test_id')] }
  const child = { id: 'x_test_child', kind: 'descendant', extends: 'person', module: 'people', workspace: 'people', title: 'Child definition', description: 'A college descendant.', status: 'draft', version: 1, attributes: [{ ...attr('x_test_extra'), cardinality: 'optional' }] }
  for (const [kind, definition] of [['entity', institution], ['descendant', child]]) {
    const response = await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: { requestId: `new-${kind}-0001`, expectedVersion: 1, kind, definition } })
    assert.equal(response.status, 201, JSON.stringify(response.body))
    assert.equal(response.body.draft.applied, false)
  }
  const invalid = await h.call('steward-1', 'POST', '/v1/platform/dictionary/drafts', { body: { requestId: 'new-version-0001', expectedVersion: 1, kind: 'entity', definition: { ...institution, version: 2 } } })
  assert.equal(invalid.body.error.code, 'DICTIONARY_ENTITY_VERSION_CONFLICT')
  assert.equal(h.api.dictionary.store.current().entities.length, 1)
})
