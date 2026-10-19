import assert from 'node:assert/strict'
import test from 'node:test'
import { ANNOUNCEMENT_LIMITS, createCampusLifeReadHandlers, createCampusLifeService, screenAnnouncement, validateAnnouncement } from './index.js'

const service = createCampusLifeService()

test('students never see draft events', () => {
  const draftNames = service.tables.events.filter((event) => event.status === 'draft').map((event) => event.name)
  const listed = service.publicEvents().map((event) => event.name)
  assert.ok(listed.length > 0)
  for (const name of draftNames) assert.ok(!listed.includes(name))
  assert.deepEqual(service.eventSummary(), { open: 8, full: 4, draft: 2 })
})

test('an audience reaches a count, never a list', () => {
  assert.equal(service.reach('all-students'), service.tables.students.length)
  assert.ok(service.reach('residents') > 0 && service.reach('commuters') > 0)
  assert.equal(service.reach('nobody'), 0)
})

test('an announcement needs a title, a message within limits and an audience', () => {
  assert.equal(validateAnnouncement({ title: 'Hi', body: 'Hello', audience: 'residents' }).length, 0)
  assert.equal(validateAnnouncement({}).length, 3)
  assert.equal(validateAnnouncement({ title: 'x'.repeat(ANNOUNCEMENT_LIMITS.titleMax + 1), body: 'b', audience: 'residents' }).length, 1)
  assert.equal(validateAnnouncement({ title: 't', body: 'b', audience: 'staff' }).length, 1)
})

test('screening raises attention by risk terms and never decides alone', () => {
  assert.equal(screenAnnouncement({ title: 'Cookout', body: 'Free food' }).risk, 'none')
  assert.equal(screenAnnouncement({ title: 'Notice', body: 'unsafe' }).risk, 'low')
  assert.equal(screenAnnouncement({ title: 'Notice', body: 'unsafe threat' }).risk, 'high')
})

test('event search answers with public events, filtered by text', () => {
  const handlers = createCampusLifeReadHandlers(service)
  assert.ok(handlers['highered.campus-life.event-search']({ query: {} }).events.length > 0)
  assert.equal(handlers['highered.campus-life.event-search']({ query: { q: 'zzzz-none' } }).found, false)
})
