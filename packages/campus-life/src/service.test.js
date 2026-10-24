import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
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

const CLUBS = 'highered.campus-life.club-directory'
const dataset = defaultDataset()
const clubHandler = (clubs) => createCampusLifeReadHandlers(createCampusLifeService({ ...dataset, tables: { ...dataset.tables, clubs } }))[CLUBS]
const PRIVATE = { officerEmail: 'treasurer.private@example.edu', officerPhone: '412-555-0142', advisorEmail: 'advisor.private@example.edu', members: ['S1000001', 'S1000002'], memberCount: 31 }
const ROWS = [
  { id: 'C2', name: 'Robotics Club', category: 'Technology', description: 'Build and race robots.', status: 'active', meets: 'Thursdays 6pm, Benedum 102', publicContact: 'robotics@clubs.example.edu', ...PRIVATE },
  { id: 'C1', name: 'Chess Society', category: 'Games', description: 'Casual and rated play.', status: 'active', meets: 'Tuesdays 7pm', publicContact: null, ...PRIVATE },
  { id: 'C3', name: 'Defunct Robotics Rivals', category: 'Technology', description: 'Gone.', status: 'inactive' },
  { id: 'C4', name: 'Pending Film Club', category: 'Arts', description: 'Waiting for approval.', status: 'pending' },
  { id: 'C5', name: '', category: 'Arts', status: 'active' },
]

test('with no club data the handler says so and invents nothing', () => {
  const answer = createCampusLifeReadHandlers(service)[CLUBS]({ query: {} })
  assert.equal(answer.found, false)
  assert.match(answer.message, /not recorded/)
  assert.deepEqual(Object.keys(answer).sort(), ['found', 'message'])
})

test('the directory lists active clubs by name with what they chose to publish, and nothing about their officers or members', () => {
  const answer = clubHandler(ROWS)({ query: {} })
  assert.equal(answer.found, true)
  assert.deepEqual(answer.clubs.map((club) => club.id), ['C1', 'C2'], 'inactive, pending and nameless rows are not listed')
  assert.equal(answer.total, 2)
  assert.deepEqual(answer.categories, ['Games', 'Technology'])
  assert.deepEqual(Object.keys(answer.clubs[1]).sort(), ['category', 'contact', 'description', 'id', 'meets', 'name'])
  assert.equal(answer.clubs[1].contact, 'robotics@clubs.example.edu')
  const text = JSON.stringify(answer)
  for (const secret of [PRIVATE.officerEmail, PRIVATE.officerPhone, PRIVATE.advisorEmail, 'S1000001', 'memberCount', 'members']) assert.equal(text.includes(secret), false, secret)
})

test('a search or a category narrows the directory, and no match says so', () => {
  const run = clubHandler(ROWS)
  assert.deepEqual(run({ query: { q: 'robot' } }).clubs.map((club) => club.id), ['C2'])
  assert.deepEqual(run({ query: { q: 'RATED' } }).clubs.map((club) => club.id), ['C1'])
  assert.deepEqual(run({ query: { category: 'games' } }).clubs.map((club) => club.id), ['C1'])
  const none = run({ query: { q: 'quidditch' } })
  assert.equal(none.found, false)
  assert.match(none.message, /No club matches/)
})

test('long text and a large directory are bounded', () => {
  const many = Array.from({ length: 80 }, (_, index) => ({ id: `K${index}`, name: `Club ${String(index).padStart(2, '0')}`, status: 'active', description: 'd'.repeat(900), meets: 'm'.repeat(500), publicContact: 'c'.repeat(500) }))
  const answer = clubHandler(many)({ query: {} })
  assert.equal(answer.clubs.length, 50)
  assert.equal(answer.total, 80)
  assert.ok(answer.clubs.every((club) => club.description.length === 400 && club.meets.length === 160 && club.contact.length === 160))
})

test('reading the directory changes nothing', () => {
  const rows = structuredClone(ROWS)
  const before = JSON.stringify(rows)
  const answer = clubHandler(rows)({ query: {} })
  answer.clubs.length = 0
  answer.categories.push('forged')
  assert.equal(JSON.stringify(rows), before)
})
