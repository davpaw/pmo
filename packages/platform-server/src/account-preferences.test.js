import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { closedPreferences, createAccountPreferencesStore } from './account-preferences-store.js'

// Step 8.27.48: a student's display and notification choices kept on their account, with their agreement, readable only by them.
const PATH = '/v1/platform/account-preferences'
const PREFS = { theme: 'dark', language: 'es', locale: 'es-US', timeZone: 'America/New_York', textSize: 2, reducedMotion: true, density: 'compact', notifications: { reminders: true, deadlines: false } }
const put = (h, who, preferences) => h.call(who, 'PUT', PATH, { body: { preferences } })

test('nothing is stored or returned until the person saves; saving is their agreement and is recorded as consent', async () => {
  const h = createHarness()
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body, { kept: false })
  const saved = await put(h, 'student-1', PREFS)
  assert.equal(saved.status, 200); assert.equal(saved.body.kept, true); assert.deepEqual(saved.body.preferences, PREFS)
  assert.ok(h.api.consent.scopesFor('student-1').includes('account-preferences'))
  const read = await h.call('student-1', 'GET', PATH)
  assert.deepEqual(read.body.preferences, PREFS)
  assert.equal(h.api.audit.query({ type: 'account_preferences.saved' }).length, 1)
  assert.doesNotMatch(JSON.stringify(h.api.audit.query({ type: 'account_preferences.saved' })), /America|compact|dark/, 'the audit names fields, not values')
})

test('another person never reads it, and each person has their own copy', async () => {
  const h = createHarness()
  await put(h, 'student-1', PREFS)
  const other = await h.call('student-2', 'GET', PATH)
  assert.deepEqual(other.body, { kept: false })
  await put(h, 'student-2', { language: 'en' })
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body.preferences, PREFS)
  assert.deepEqual((await h.call('student-2', 'GET', PATH)).body.preferences, { language: 'en' })
  const named = await h.call('student-2', 'PUT', PATH, { body: { personId: 'student-1', preferences: { language: 'fr' } } })
  assert.equal(named.status, 400, 'no request names another person')
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body.preferences, PREFS)
})

test('removing it, or withdrawing the consent any way, deletes the stored copy, and only the audit remembers that it happened', async () => {
  const h = createHarness()
  await put(h, 'student-1', PREFS)
  const gone = await h.call('student-1', 'DELETE', PATH, { body: {} })
  assert.deepEqual(gone.body, { kept: false, removed: true })
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body, { kept: false })
  assert.equal(h.api.consent.scopesFor('student-1').includes('account-preferences'), false)
  assert.equal(h.api.audit.query({ type: 'account_preferences.removed' }).length, 1)
  await put(h, 'student-1', PREFS)
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [] } })
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body, { kept: false }, 'withdrawing consent directly deletes the copy')
  assert.equal(h.api.audit.query({ type: 'account_preferences.removed' }).length, 2)
})

test('only the closed shape is accepted: no colours, image, name, number or nested record', () => {
  assert.deepEqual(closedPreferences({ theme: 'dark', notifications: { reminders: true } }), { theme: 'dark', notifications: { reminders: true } })
  for (const bad of [null, [], {}, { background: 'x' }, { backgroundImage: 'data:image/png;base64,AAAA' }, { name: 'Jo' }, { theme: '<script>' }, { language: 'English please' }, { timeZone: 'a'.repeat(50) }, { textSize: 99 },
    { notifications: { smsNumber: '412-555-0100' } }, { notifications: { sms: 'yes' } }, { notifications: [true] }, { reducedMotion: 'yes' }, { theme: 'dark', extra: 1 }]) {
    assert.equal(closedPreferences(bad), null, JSON.stringify(bad))
  }
})

test('the store survives a restart from storage and refuses a corrupt one', () => {
  const data = new Map(), storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  const first = createAccountPreferencesStore({ storage })
  first.set('p1', { language: 'es' })
  assert.deepEqual(createAccountPreferencesStore({ storage }).get('p1').preferences, { language: 'es' })
  data.set('account-preferences-v1', 'not json')
  assert.throws(() => createAccountPreferencesStore({ storage }), /unreadable/)
})

test('an invalid save changes nothing and does not record consent', async () => {
  const h = createHarness()
  const bad = await put(h, 'student-1', { theme: 'dark', notifications: { smsNumber: '412-555-0100' } })
  assert.equal(bad.status, 400)
  assert.equal(h.api.consent.scopesFor('student-1').includes('account-preferences'), false)
  assert.deepEqual((await h.call('student-1', 'GET', PATH)).body, { kept: false })
})

test('the reminder service reads only the three channel choices, and nothing when none were kept', async () => {
  const { createAccountPreferencesStore, channelChoicesFor } = await import('./account-preferences-store.js')
  const items = new Map(), storage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: key => items.delete(key) }
  const store = createAccountPreferencesStore({ storage, audit: { append() {} }, now: () => 1 })
  const choices = channelChoicesFor(store)
  assert.equal(choices('p1'), null)
  store.set('p1', { theme: 'daylight', notifications: { email: true, text: false } })
  assert.deepEqual(choices('p1'), { email: true, text: false, inApp: false })
  store.set('p2', { theme: 'daylight' })
  assert.equal(choices('p2'), null)
  store.remove('p1')
  assert.equal(choices('p1'), null)
})

test('the server seam the reminder service reads follows the account: kept choices, then none after withdrawal', async () => {
  const h = createHarness()
  assert.equal(h.api.channelChoicesFor('student-1'), null)
  await put(h, 'student-1', { ...PREFS, notifications: { email: false, text: false, inApp: true } })
  assert.deepEqual(h.api.channelChoicesFor('student-1'), { email: false, text: false, inApp: true })
  assert.equal(h.api.channelChoicesFor('student-2'), null)
  await h.call('student-1', 'DELETE', PATH, { body: {} })
  assert.equal(h.api.channelChoicesFor('student-1'), null)
})
