import test from 'node:test'
import assert from 'node:assert/strict'
import { createDiningBalanceFeed } from './balance-feed.js'
const now = Date.parse('2026-10-26T12:00:00Z')
const row = { studentId: 's1', planId: 'p1', planName: 'College plan', swipesInPlan: 100, swipesRemaining: 42, flexRemainingCents: 500 }
const data = { schema: 'highered.dining.balances.v1', asOf: new Date(now).toISOString(), records: [row] }
test('card/POS balances come from the current snapshot and reveal only the requested person', async () => {
  const service = createDiningBalanceFeed({ read: async () => ({ ok: true, data }), now: () => now })
  assert.equal((await service.balanceFor('s1')).swipesRemaining, 42)
  assert.equal((await service.balanceFor('s2')).found, false)
  assert.equal(JSON.stringify(await service.balanceFor('s1')).includes('studentId'), false)
  row.swipesRemaining = 40
  assert.equal((await service.balanceFor('s1')).swipesRemaining, 40)
})
test('a malformed, stale or failed dining source returns no student records or fallback balance', async () => {
  for (const read of [async () => { throw Error('private-student') }, async () => ({ ok: true, data: { ...data, records: [{ studentId: 'private-student' }] } }), async () => ({ ok: true, data: { ...data, asOf: '2020-01-01T00:00:00Z' } })]) {
    const result = await createDiningBalanceFeed({ read, now: () => now }).balanceFor('s1')
    assert.equal(result.notLoaded, true)
    assert.equal(JSON.stringify(result).includes('private-student'), false)
  }
})
