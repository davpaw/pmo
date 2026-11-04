import test from 'node:test'
import assert from 'node:assert/strict'
import { createCampusDirectoryFeeds } from './feeds.js'
import { createCampusMessageDelivery } from './delivery.js'
const now = Date.parse('2026-10-26T12:00:00Z')
test('calendar and organization feeds publish only public fields and approved states', async () => {
  const feeds = createCampusDirectoryFeeds({ now: () => now, read: async (kind) => ({ ok: true, data: { schema: kind === 'calendar' ? 'highered.campus.events.v1' : 'highered.campus.clubs.v1', asOf: new Date(now).toISOString(), records: kind === 'calendar' ? [
    { id: 'e1', name: 'Open', startsAt: new Date(now).toISOString(), capacity: 10, status: 'open', privateNotes: 'private' },
    { id: 'e2', name: 'Draft', startsAt: new Date(now).toISOString(), capacity: 10, status: 'draft' },
  ] : [{ id: 'c1', name: 'Robots', status: 'active', publicContact: 'Club desk', officerEmail: 'private', members: ['private'] }] } }) })
  assert.equal((await feeds.events()).events.length, 1)
  assert.equal((await feeds.clubs()).clubs[0].contact, 'Club desk')
  assert.equal(JSON.stringify([await feeds.events(), await feeds.clubs()]).includes('private'), false)
  assert.equal((await createCampusDirectoryFeeds({ read: async () => { throw Error('private') } }).events()).notLoaded, true)
})
test('only an approved publication is sent, with an idempotency key and minimum message fields', async () => {
  const sent = []
  const deliver = createCampusMessageDelivery({ now: () => now, send: async (...args) => { sent.push(args); return { ok: true } } })
  const proposal = { id: 'p1', version: 1, status: 'approved', steps: [{ workUnitId: 'highered.campus-life.campus-message', payload: { action: 'publish', title: 'Picnic', body: 'Join us', audience: 'all-students', ignored: 'private' } }] }
  const grant = { proposalId: 'p1', status: 'approved', approvedBy: ['reviewer'], workUnitIds: ['highered.campus-life.campus-message'], decision: { executable: true }, expiresAt: new Date(now + 60000).toISOString() }
  assert.equal((await deliver({ proposal, grant: null })).ok, false)
  assert.equal((await deliver({ proposal: { ...proposal, status: 'awaiting_approval' }, grant })).ok, false)
  assert.equal((await deliver({ proposal, grant: { ...grant, expiresAt: 'invalid' } })).ok, false)
  assert.equal((await deliver({ proposal: { ...proposal, steps: [{ ...proposal.steps[0], payload: { ...proposal.steps[0].payload, body: { unsafe: true } } }] }, grant })).ok, false)
  assert.equal(sent.length, 0)
  assert.equal((await deliver({ proposal, grant })).ok, true)
  assert.equal(sent[0][2], 'p1:1:campus-message')
  assert.equal(JSON.stringify(sent).includes('private'), false)
})
