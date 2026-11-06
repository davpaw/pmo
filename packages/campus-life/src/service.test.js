import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { ANNOUNCEMENT_LIMITS, DEFAULT_MODERATION_RULE, ESCALATED_EVENT, applyModerationRuleChange, createCampusLifeReadHandlers, createCampusLifeService, decideModeration, moderationQueue, moderationSummary, reportContent, screenAnnouncement, validateAnnouncement, withheldTargets } from './index.js'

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

const T = '2026-10-20T00:00:00Z'
const authors = { 'message:M1': 'S9', 'event:EV1': 'S9' }
const authorOf = (kind, id) => authors[`${kind}:${id}`] ?? null
const flag = (reports, over) => reportContent(reports, { targetKind: 'message', targetId: 'M1', reporterId: 'S1', reason: 'spam', at: T, ...over }, { authorOf })
const flagged = (n, over = {}) => Array.from({ length: n }).reduce((reports, _, index) => flag(reports, { reporterId: `R${index}`, ...over }).reports, [])

test('a report names a message or event, a reason and a reporter, and one person reports a post once', () => {
  assert.equal(flag([]).ok, true)
  assert.equal(flag([], { targetKind: 'club' }).ok, false)
  assert.equal(flag([], { reason: 'dislike' }).ok, false)
  assert.equal(flag([], { reporterId: 'S9' }).ok, false)
  assert.equal(flag([], { targetId: '' }).ok, false)
  assert.equal(flag([], { at: 'soon' }).ok, false)
  assert.equal(flag(flag([]).reports).ok, false)
  assert.equal(flag(flag([]).reports, { reporterId: 'S2' }).ok, true)
})

test('a post goes to a reviewer after enough different people flag it, or at once for safety', () => {
  assert.equal(moderationQueue(flagged(2)).length, 0)
  assert.deepEqual(moderationQueue(flagged(3)).map((item) => [item.targetId, item.reports, item.urgent]), [['M1', 3, false]])
  assert.deepEqual(moderationQueue(flag([], { reason: 'safety' }).reports).map((item) => item.urgent), [true])
  assert.equal(moderationQueue(flagged(2), { reviewAfterReports: 2 }).length, 1)
  const mixed = [...flagged(3), ...flag([], { targetKind: 'event', targetId: 'EV1', reason: 'safety', reporterId: 'S5' }).reports]
  assert.deepEqual(moderationQueue(mixed).map((item) => item.targetKind), ['event', 'message'])
})

test('the office sees counts that name no post and no person', () => {
  const summary = moderationSummary(flagged(3))
  assert.equal(summary.waiting, 'fewer than 5')
  assert.doesNotMatch(JSON.stringify(summary), /M1|R0|S1/)
  assert.equal(moderationSummary([]).waiting, 0)
})

test('a reviewer who is not the author or a reporter keeps, removes or escalates, and the decision closes the reports', () => {
  const reports = flagged(3)
  const decide = (over, list = reports) => decideModeration(list, { targetKind: 'message', targetId: 'M1', decision: 'remove', by: 'E1', at: T, ...over }, { authorOf })
  const removed = decide()
  assert.equal(removed.ok, true)
  assert.equal(removed.outcome.visibility, 'hidden')
  assert.ok(removed.reports.every((item) => item.decision === 'remove' && item.decidedBy === 'E1'))
  assert.equal(reports[0].decision, undefined)
  assert.equal(moderationQueue(removed.reports).length, 0)
  assert.equal(decide({ decision: 'keep' }).outcome.visibility, 'visible')
  assert.deepEqual(decide({ decision: 'escalate' }).outcome.handoff, { event: ESCALATED_EVENT, to: 'safety', targetKind: 'message', targetId: 'M1' })
  assert.equal(decide({ by: 'S9' }).ok, false)
  assert.equal(decide({ by: 'R1' }).ok, false)
  assert.equal(decide({ decision: 'ban' }).ok, false)
  assert.equal(decide({ by: '' }).ok, false)
  assert.equal(decide({ at: 'soon' }).ok, false)
  assert.equal(decide({}, []).ok, false)
  assert.equal(decide({}, removed.reports).ok, false)
})

test('a removed event, or one held for a safety report, is not listed', () => {
  const [first] = service.publicEvents()
  const held = reportContent([], { targetKind: 'event', targetId: first.id, reporterId: 'S1', reason: 'safety', at: T }).reports
  assert.ok(withheldTargets(held, 'event').has(first.id))
  assert.ok(!service.publicEvents('', { reports: held }).some((event) => event.id === first.id))
  const removed = decideModeration(held, { targetKind: 'event', targetId: first.id, decision: 'remove', by: 'E1', at: T }).reports
  assert.ok(!service.publicEvents('', { reports: removed }).some((event) => event.id === first.id))
  const kept = decideModeration(held, { targetKind: 'event', targetId: first.id, decision: 'keep', by: 'E1', at: T }).reports
  assert.ok(service.publicEvents('', { reports: kept }).some((event) => event.id === first.id))
  assert.equal(service.publicEvents().length, service.publicEvents('', { reports: flagged(2) }).length)
})

test('the review threshold stays inside its limits', () => {
  assert.equal(applyModerationRuleChange(DEFAULT_MODERATION_RULE, { reviewAfterReports: 0 }).ok, false)
  assert.equal(applyModerationRuleChange(DEFAULT_MODERATION_RULE, { reviewAfterReports: 11 }).ok, false)
  assert.equal(applyModerationRuleChange(DEFAULT_MODERATION_RULE, { reviewAfterReports: 2.5 }).ok, false)
  assert.equal(applyModerationRuleChange(DEFAULT_MODERATION_RULE, { reviewAfterReports: 5 }).rule.reviewAfterReports, 5)
})

const clDataset = defaultDataset()
const clHandlers = (extra, options) => createCampusLifeReadHandlers(createCampusLifeService({ ...clDataset, tables: { ...clDataset.tables, ...extra } }), options)
const QUEUE = 'highered.campus-life.moderation-queue'

test('the moderation queue is for reviewers, names no reporter, and says so when no reports are recorded', () => {
  assert.deepEqual(createCampusLifeReadHandlers(service)[QUEUE].roles, ['events-moderator', 'student-affairs'])
  assert.equal(createCampusLifeReadHandlers(service)[QUEUE].run().found, false)
  const at = clDataset.meta.asOf
  const reports = ['R1', 'R2', 'R3'].map((reporterId, index) => ({ id: `RPT-${index + 1}`, targetKind: 'message', targetId: 'M1', reporterId, reason: 'spam', at }))
  const answer = clHandlers({ contentReports: reports })[QUEUE].run()
  assert.equal(answer.found, true)
  assert.deepEqual(answer.queue.map((item) => [item.targetId, item.reports]), [['M1', 3]])
  assert.doesNotMatch(JSON.stringify(answer), /R1|R2|R3|reporterId/)
  assert.equal(clHandlers({ contentReports: reports }, { rule: { reviewAfterReports: 4 } })[QUEUE].run().queue.length, 0, 'the threshold comes from the rule in force')
})

test('an event removed on review is no longer listed by event search', () => {
  const [event] = service.publicEvents()
  const removed = [{ id: 'RPT-1', targetKind: 'event', targetId: event.id, reporterId: 'R1', reason: 'spam', at: clDataset.meta.asOf, decision: 'remove', decidedBy: 'M1', decidedAt: clDataset.meta.asOf }]
  assert.ok(clHandlers({})['highered.campus-life.event-search']({ query: {} }).events.some((item) => item.id === event.id))
  assert.ok(!clHandlers({ contentReports: removed })['highered.campus-life.event-search']({ query: {} }).events.some((item) => item.id === event.id))
})
