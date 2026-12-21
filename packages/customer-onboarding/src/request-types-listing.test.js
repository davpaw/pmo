import test from 'node:test'
import assert from 'node:assert/strict'
import { requestTypesListing } from './index.js'

// Step 8.10.16: onboarding lists the request types and offices setup recorded, and invents nothing when there are none.
const words = (title, example) => ({ 'en-US': { title, ...(example ? { example } : {}) }, 'es-US': { title: `${title} (es)`, ...(example ? { example: `${example} (es)` } : {}) } })
const TYPES = [{ id: 'room-issue', kind: 'ticket', office: 'residence-life', words: words('Room issue') }, { id: 'dinner', kind: 'ask', source: 'dining.menu', feed: 'DINING_FEED_REF', words: words('Dinner', 'What is for dinner?') },
  { id: 'it-help', kind: 'ticket', office: 'it', status: 'retired', retiredAt: '2026-12-20', words: words('IT help') }]

test('with nothing recorded, onboarding says so and lists nothing', () => {
  assert.equal(requestTypesListing(undefined).status, 'not-recorded')
  const none = requestTypesListing({ requestTypes: [] })
  assert.equal(none.status, 'none-recorded'); assert.deepEqual(none.types, []); assert.match(none.text, /nothing is made up/)
})

test('it lists each type with its kind, status and titles, the ticket offices and the feed reference names', () => {
  const list = requestTypesListing({ requestTypes: TYPES })
  assert.equal(list.status, 'recorded')
  assert.deepEqual(list.types.map((row) => [row.id, row.kind, row.status]), [['room-issue', 'ticket', 'active'], ['dinner', 'ask', 'active'], ['it-help', 'ticket', 'retired']])
  assert.deepEqual(list.types[0].titles, { 'en-US': 'Room issue', 'es-US': 'Room issue (es)' })
  assert.deepEqual(list.offices, ['it', 'residence-life']); assert.deepEqual(list.feeds, ['DINING_FEED_REF'])
  assert.match(list.text, /2 active and 1 retired/)
})

test('a list that fails the contract is reported, not listed', () => {
  const bad = requestTypesListing({ requestTypes: [{ id: 'x', kind: 'ticket', words: words('X') }] })
  assert.equal(bad.status, 'invalid'); assert.deepEqual(bad.types, []); assert.ok(bad.problems.length)
})

test('it reads the resources the setup adapter records (types, offices, feed references) and ignores nothing it needs', () => {
  const resources = { connectionState: 'configured_not_activated', requestTypes: TYPES, offices: ['residence-life', 'it'], feedReferences: ['DINING_FEED_REF'], status: 'recorded' }
  const list = requestTypesListing(resources)
  assert.equal(list.types.length, 3); assert.deepEqual(list.feeds, resources.feedReferences)
})

// Step 8.10.19: onboarding lists who reads each office's tickets and how long closed tickets are kept.
test('onboarding lists the staff roles per ticket office and the retention period, and says tickets are read only by them and the student', () => {
  const rec = { requestTypes: [{ id: 'room-issue', kind: 'ticket', office: 'residence-life', words: { 'en-US': { title: 'Room' }, 'es-US': { title: 'Cuarto' } } }], officeRoles: { 'residence-life': ['housing-coordinator'] }, retentionMonths: 24 }
  const listing = requestTypesListing(rec)
  assert.deepEqual(listing.ticketOffices, [{ office: 'residence-life', roles: ['housing-coordinator'] }]); assert.equal(listing.retentionMonths, 24)
  assert.match(listing.text, /read only by the student and these roles: residence-life \(housing-coordinator\)/); assert.match(listing.text, /kept 24 months, then removed/)
  assert.match(requestTypesListing({ ...rec, officeRoles: {}, retentionMonths: undefined }).text, /no role set.*kept 12 months/)
  assert.doesNotMatch(requestTypesListing({ requestTypes: [] }).text, /Tickets are read/)
})
