import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHarness } from './test-harness.js'
import { createPersonProfileStore } from './person-profile-store.js'

const setup = () => createHarness()
const person = (id) => ({ id, kind: 'person' })
const legal = { names: { legal: { full: 'Zoë Legal' } } }
const choices = { names: { chosen: { state: 'provided', value: '秘密 Chosen' }, pronunciation: { state: 'provided', value: { text: 'Zoh ee' } } }, pronouns: { state: 'provided', value: { kind: 'listed', sets: ['they-them'] } } }
const seed = (h, id = 'student-1', seedKind = 'student') => h.api.profiles.importRecord(id, legal, { actor: { id: 'sis-import', kind: 'system' }, seedKind, expectedVersion: 0 })
const own = (h, changes, expectedVersion = 1, actor = 'student-1') => h.call(actor, 'PUT', '/v1/platform/profile', { body: { changes, expectedVersion } })
const other = (h, actor, query = {}) => h.call(actor, 'GET', '/v1/platform/profiles/student-1', { query: { accessReason: 'Academic advising', ...query } })

test('self-service persists person-owned values and provenance with history across restart', async t => {
  const h = setup(t); seed(h)
  const changed = await own(h, choices)
  assert.equal(changed.status, 200, JSON.stringify(changed.body))
  assert.equal(changed.body.version, 2)
  h.restart()
  const read = await h.call('student-1', 'GET', '/v1/platform/profile')
  assert.equal(read.body.profile.names.chosen.value, '秘密 Chosen')
  assert.equal(read.body.provenance['names.chosen'].actorId, 'student-1')
  assert.equal(read.body.provenance['names.chosen'].source, 'person')
  const history = await h.call('student-1', 'GET', '/v1/platform/profile/history')
  assert.equal(history.body.history.length, 2)
  assert.equal(history.body.history[0].values.profile.names.chosen, undefined)
  const audit = JSON.stringify(h.api.audit.entries())
  for (const secret of ['Zoë Legal', '秘密 Chosen', 'Zoh ee', 'they-them']) assert.ok(!audit.includes(secret), secret)
  assert.ok(audit.includes('names.chosen'))
})

test('self API refuses forged identity, legal edits, unknown fields and malformed values', async t => {
  const h = setup(t); seed(h)
  assert.equal((await h.call(null, 'GET', '/v1/platform/profile')).status, 401)
  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/profile', { body: { personId: 'student-2', changes: choices, expectedVersion: 1 } })).status, 400)
  for (const changes of [legal, { visibility: { arbitrary: true } }, { names: { chosen: { state: 'provided', value: '<script>' } } }]) assert.ok((await own(h, changes)).status >= 400)
  assert.equal(h.api.profiles.self('student-1').version, 1)
  assert.equal((await own(h, choices, undefined, 'student-2')).status, 404)
  assert.equal((await other(h, 'student-2')).status, 403)
  assert.equal((await other(h, 'admin-1')).status, 403)
  assert.equal((await other(h, 'service-1')).status, 403)
})

test('imports, registrars, administrators and proxies cannot overwrite person-owned fields', async t => {
  const h = setup(t); seed(h)
  assert.equal((await own(h, choices)).status, 200)
  for (const actor of ['registrar-1', 'admin-1', 'proxy-1']) {
    const result = await h.call(actor, 'PUT', '/v1/platform/profiles/student-1/legal', { body: { changes: { ...legal, ...choices }, evidenceRef: 'case-123', expectedVersion: 2 } })
    assert.equal(result.status, 403)
  }
  assert.throws(() => h.api.profiles.importRecord('student-1', choices, { actor: { id: 'sis', kind: 'system' }, expectedVersion: 2 }), { code: 'PROFILE_FIELD_OWNERSHIP' })
  assert.throws(() => h.api.profiles.updateSelf('student-1', choices, { actor: person('admin-1'), expectedVersion: 2 }), { code: 'PROFILE_FIELD_OWNERSHIP' })
  assert.equal(h.api.profiles.self('student-1').version, 2)
  assert.ok(h.api.audit.entries().some(e => e.event.type === 'profile.change_refused'))
})

test('legal correction needs evidence, preserves personal values and records office provenance', async t => {
  const h = setup(t); seed(h); await own(h, choices)
  const change = { names: { legal: { full: '单名' } } }
  const call = (evidenceRef) => h.call('registrar-1', 'PUT', '/v1/platform/profiles/student-1/legal', { body: { changes: change, expectedVersion: 2, ...(evidenceRef ? { evidenceRef } : {}) } })
  assert.equal((await call()).status, 400)
  assert.equal((await call('case-456')).status, 200)
  const held = h.api.profiles.self('student-1')
  assert.equal(held.profile.names.legal.full, '单名')
  assert.equal(held.profile.names.chosen.value, '秘密 Chosen')
  assert.equal(held.provenance['names.legal'].evidenceRef, 'case-456')
})

test('staff can edit their own display values but a registrar cannot edit HR-owned legal names', async t => {
  const h = setup(t); seed(h, 'advisor-1', 'staff')
  assert.equal((await own(h, choices, 1, 'advisor-1')).status, 200)
  const result = await h.call('registrar-1', 'PUT', '/v1/platform/profiles/advisor-1/legal', { body: { changes: legal, expectedVersion: 2, evidenceRef: 'case-456' } })
  assert.equal(result.status, 403)
})

test('staff reads require assignment and purpose and never expose history, provenance or hidden names', async t => {
  const h = setup(t); seed(h); await own(h, choices)
  let result = await other(h, 'advisor-1')
  assert.equal(result.status, 200, JSON.stringify(result.body))
  assert.equal(result.body.displayName, 'Zoë Legal')
  assert.equal(result.body.pronouns, undefined)
  assert.equal((await other(h, 'advisor-1', { accessReason: '' })).status, 400)
  await own(h, { visibility: { chosenName: 'staff-with-need', pronouns: 'only-me' } }, 2)
  result = await other(h, 'advisor-1')
  assert.equal(result.body.displayName, '秘密 Chosen')
  assert.ok(!JSON.stringify(result.body).includes('Zoë Legal'))
  assert.equal(result.body.provenance, undefined)
  assert.equal((await other(h, 'advisor-1', { context: 'transcript' })).status, 403)
  const official = await other(h, 'registrar-1', { context: 'transcript' })
  assert.equal(official.body.displayName, 'Zoë Legal')
  assert.equal(official.body.pronouns, undefined)
})

test('visibility matrix covers every audience, with proxy sharing independent of everyone', async t => {
  const h = setup(t); seed(h); await own(h, choices)
  const viewers = ['staff-with-need', 'instructor-of-my-courses', 'campus', 'proxy']
  const levels = ['only-me', 'staff-with-need', 'instructors-of-my-courses', 'everyone']
  for (let level = 0; level < levels.length; level++) {
    const version = h.api.profiles.self('student-1').version
    await own(h, { visibility: { chosenName: levels[level], pronouns: levels[level], pronunciation: levels[level] } }, version)
    for (let index = 0; index < viewers.length; index++) {
      const view = h.api.profiles.view('student-1', { viewer: viewers[index], context: index === 3 ? 'proxy-portal' : 'advising' })
      assert.equal(view.nameKind, index < level && index !== 3 ? 'chosen' : 'legal')
      assert.equal(Boolean(view.pronouns), index < level && index !== 3)
    }
  }
  await own(h, { visibility: { shareWithProxy: true } }, h.api.profiles.self('student-1').version)
  assert.equal(h.api.profiles.view('student-1', { viewer: 'proxy', context: 'proxy-portal' }).nameKind, 'chosen')
  assert.equal((await other(h, 'proxy-1')).status, 403, 'sharing does not itself authorize a proxy')
})

test('stale versions and missing expectedVersion fail without changing stored data', async t => {
  const h = setup(t); seed(h)
  assert.equal((await own(h, choices)).status, 200)
  assert.equal((await own(h, { pronouns: { state: 'declined' } }, 1)).status, 409)
  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/profile', { body: { changes: choices } })).status, 400)
  assert.equal(h.api.profiles.self('student-1').version, 2)
})

test('a profile can start from the published legal record; an unmatched person gets no synthetic identity', async t => {
  const h = setup(t)
  fs.writeFileSync(`${h.dir}/records/dataset-staff-v1.json`, JSON.stringify({ entity: 'staff', version: 1, rows: { 'advisor-1': { staff_id: 'advisor-1', name: 'María Staff' } } }))
  h.restart()
  const read = await h.call('advisor-1', 'GET', '/v1/platform/profile')
  assert.equal(read.body.profile.names.legal.full, 'María Staff')
  assert.equal((await own(h, choices, 0, 'advisor-1')).status, 200)
  assert.equal((await h.call('student-2', 'GET', '/v1/platform/profile')).status, 404)
})

test('two store instances refresh before checking versions; failed persistence never reports success', () => {
  const data = new Map(); let fail = false
  const storage = { getItem: key => data.get(key) ?? null, setItem(key, value) { if (fail) throw Error('disk failure'); data.set(key, value) } }
  const a = createPersonProfileStore({ storage }); const b = createPersonProfileStore({ storage })
  a.importRecord('p1', legal, { actor: person('sis'), seedKind: 'student', expectedVersion: 0 })
  b.self('p1')
  a.updateSelf('p1', choices, { actor: person('p1'), expectedVersion: 1 })
  assert.throws(() => b.updateSelf('p1', { pronouns: { state: 'declined' } }, { actor: person('p1'), expectedVersion: 1 }), { code: 'PROFILE_VERSION_CONFLICT' })
  fail = true
  assert.throws(() => b.updateSelf('p1', { pronouns: { state: 'declined' } }, { actor: person('p1'), expectedVersion: 2 }))
  assert.equal(a.self('p1').version, 2)
})

test('authorized proxy sees legal fallback, explicit sharing, immediate withdrawal and no history', async t => {
  const h = setup(t); seed(h); await own(h, choices)
  const made = await h.call('student-1', 'POST', '/v1/platform/authorizations', { body: {
    proxyId: 'proxy-1', recipient: { name: 'Parent', relationship: 'parent' }, purpose: 'Help with records',
    records: ['highered.records.transcript'], expiresAt: '2026-11-17T12:00:00.000Z', signature: { typedName: 'Student', agree: true },
  } })
  assert.equal(made.status, 201)
  assert.equal((await other(h, 'proxy-1')).body.nameKind, 'legal')
  await own(h, { visibility: { shareWithProxy: true } }, 2)
  const visible = await other(h, 'proxy-1')
  assert.equal(visible.body.nameKind, 'chosen')
  assert.deepEqual(visible.body.pronouns, choices.pronouns)
  assert.equal(visible.body.history, undefined)
  await own(h, { visibility: { shareWithProxy: false } }, 3)
  assert.equal((await other(h, 'proxy-1')).body.nameKind, 'legal')
  assert.equal((await other(h, 'proxy-2')).status, 403)
})

test('an unassigned advisor and a client-supplied viewer cannot widen profile access', async () => {
  const h = createHarness({ assignments: [] }); seed(h)
  assert.equal((await other(h, 'advisor-1', { viewer: 'self', context: 'advising' })).status, 403)
  const result = await h.call('student-2', 'GET', '/v1/platform/profile', { query: { personId: 'student-1', viewer: 'self' } })
  assert.equal(result.status, 404)
})

test('declining personal fields preserves provenance and invalid persisted profiles fail closed', async t => {
  const h = setup(t); seed(h); await own(h, choices)
  assert.equal((await own(h, { names: { chosen: { state: 'declined' } }, pronouns: { state: 'declined' } }, 2)).status, 200)
  const original = JSON.parse(fs.readFileSync(`${h.dir}/records/person-profiles-v1.json`, 'utf8'))
  original.rows['student-1'].profile.personId = 'student-2'
  fs.writeFileSync(`${h.dir}/records/person-profiles-v1.json`, JSON.stringify(original))
  const result = await h.call('student-1', 'GET', '/v1/platform/profile')
  assert.equal(result.status, 503)
  assert.equal(JSON.stringify(result.body).includes('秘密'), false)
})

test('a person saves their display settings on their own profile; others and bad values are refused (7.10.58)', async t => {
  const h = setup(t); seed(h)
  const display = { language: { state: 'provided', value: 'es-US' }, textSize: { state: 'provided', value: 'larger' }, reducedMotion: { state: 'provided', value: true }, theme: { state: 'provided', value: 'access' } }
  const saved = await own(h, { display })
  assert.equal(saved.status, 200)
  assert.deepEqual(h.api.profiles.self('student-1').profile.display, display)
  const version = h.api.profiles.self('student-1').version
  for (const bad of [{ display: { textSize: { state: 'provided', value: 'huge' } } }, { display: { reducedMotion: { state: 'provided', value: 'yes' } } }, { display: { theme: { state: 'provided', value: 'neon' } } }, { display: { language: { state: 'provided', value: 'not a tag' } } }, { display: { colour: { state: 'provided', value: 'red' } } }]) {
    assert.ok((await h.call('student-1', 'PUT', '/v1/platform/profile', { body: { changes: bad, expectedVersion: version } })).status >= 400)
  }
  assert.throws(() => h.api.profiles.updateSelf('student-1', { display }, { actor: person('admin-1'), expectedVersion: version }), { code: 'PROFILE_FIELD_OWNERSHIP' })
  assert.equal(h.api.profiles.self('student-1').version, version)
})
