import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMPUS_CONNECTIONS, validateCampusFeed, isConnectionUrl } from './campus-connections.js'
const now = Date.parse('2026-10-26T12:00:00Z')
test('snapshots reject stale, future, malformed and duplicate records without echoing source data', () => {
  const feed = { schema: CAMPUS_CONNECTIONS.dining.schema, asOf: new Date(now).toISOString(), records: [{ studentId: 's1', planId: 'p1', planName: 'Basic', swipesInPlan: 100, swipesRemaining: 10, flexRemainingCents: 500 }] }
  assert.deepEqual(validateCampusFeed('dining', feed, { now }), [])
  for (const bad of [{ ...feed, asOf: '2020-01-01T00:00:00Z' }, { ...feed, asOf: '2030-01-01T00:00:00Z' }, { ...feed, records: [...feed.records, ...feed.records] }, { ...feed, records: [{ studentId: 'private-student', swipesRemaining: -1 }] }]) {
    const errors = validateCampusFeed('dining', bad, { now })
    assert.ok(errors.length)
    assert.equal(JSON.stringify(errors).includes('private-student'), false)
  }
})
test('connection addresses cannot carry a credential, query or fragment', () => {
  assert.equal(isConnectionUrl('https://college.edu/feed'), true)
  for (const url of ['http://college.edu', 'https://u:p@college.edu', 'https://college.edu?token=x', 'https://college.edu#x']) assert.equal(isConnectionUrl(url), false)
})
