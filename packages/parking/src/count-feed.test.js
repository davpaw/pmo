import test from 'node:test'
import assert from 'node:assert/strict'
import { createParkingCountFeed } from './count-feed.js'
const now = Date.parse('2026-10-26T12:00:00Z')
const data = { schema: 'highered.parking.counts.v1', asOf: new Date(now).toISOString(), records: [{ lotId: 'real-lot', name: 'West', permitType: 'commuter', capacity: 100, occupied: 90 }] }
test('gate snapshots replace counts without replaying increments', async () => {
  const feed = createParkingCountFeed({ read: async () => ({ ok: true, data }), now: () => now })
  assert.equal((await feed.availability()).lots[0].spacesLeft, 10)
  assert.equal((await feed.availability()).lots[0].spacesLeft, 10)
  assert.equal((await feed.availability()).lots[0].crowded, true)
})
test('impossible gate counts and provider failure do not fall back to modeled lots', async () => {
  for (const read of [async () => ({ ok: false }), async () => ({ ok: true, data: { ...data, records: [{ ...data.records[0], occupied: 101 }] } })]) assert.equal((await createParkingCountFeed({ read, now: () => now }).availability()).notLoaded, true)
})
