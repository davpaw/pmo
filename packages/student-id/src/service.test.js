import assert from 'node:assert/strict'
import test from 'node:test'
import { CARD_STAGES, DEFAULT_ISSUE_RULE, advanceCard, applyIssueRuleChange, cardStage, createIdReadHandlers, createStudentIdService, credentialView, eventsFromCredentials, issueReadiness, productionQueue, waitTimes } from './index.js'

const service = createStudentIdService()
const [row] = service.tables.credentials

test('the holder sees the card status and what it opens, and only the last four digits', () => {
  const view = credentialView(row)
  assert.equal(view.cardEnding, row.cardNumber.slice(-4))
  assert.doesNotMatch(JSON.stringify(view), new RegExp(row.cardNumber))
  assert.equal(view.access.length, 4)
})

test('the read handler answers for the subject only', () => {
  const handler = createIdReadHandlers(service)['highered.identity.credential-status']
  assert.equal(handler({ subject: row.studentId }).found, true)
  assert.equal(handler({ subject: 'S0' }).found, false)
})

test('the issue rule names real systems, once each, and at least one', () => {
  assert.equal(applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: [] }).ok, false)
  assert.equal(applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: ['parking'] }).ok, false)
  assert.equal(applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: ['dining', 'dining'] }).ok, false)
  assert.deepEqual([...applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: ['library'] }).rule.requiredSystems], ['library'])
})

test('readiness is counts, and requiring every system never readies more cards', () => {
  const light = issueReadiness(service, { requiredSystems: ['library'] })
  const strict = issueReadiness(service, { requiredSystems: ['library', 'housing', 'dining', 'recreation'] })
  const n = (value) => (typeof value === 'number' ? value : 1)
  assert.ok(n(strict.readyToIssue) <= n(light.readyToIssue) || typeof strict.readyToIssue === 'string')
  assert.doesNotMatch(JSON.stringify(strict), /S1\d{6}|C\d{8}/)
})

const synced = (...systems) => ['library', 'housing', 'dining', 'recreation'].map((system) => ({ system, sync: systems.includes(system) ? 'ok' : 'pending' }))
const card = (over) => ({ studentId: 'S1', status: 'photo-pending', photoStatus: 'accepted', accessSystems: synced('housing', 'dining'), ...over })
const move = (row, to, over = {}) => advanceCard(row, { to, at: '2026-10-20T00:00:00Z', by: 'E1', ...over })

test('a card moves one stage at a time, and the stage comes from its status', () => {
  assert.equal(cardStage(card()), 'awaiting-photo')
  assert.equal(cardStage(card({ status: 'suspended' })), null)
  assert.equal(move(card(), 'requested').event.kind, 'requested')
  assert.equal(move(card(), 'printing').ok, false)
  assert.equal(move(card({ status: 'replacement-pending' }), 'printing').event.kind, 'printed')
  assert.equal(move(card({ status: 'suspended' }), 'requested').ok, false)
  assert.equal(move(card({ status: 'active' }), 'activated').ok, false)
})

test('a card is requested only with an accepted photo, and moved by a named person on a real date', () => {
  assert.equal(move(card({ photoStatus: 'pending' }), 'requested').ok, false)
  assert.equal(move(card(), 'requested', { by: '' }).ok, false)
  assert.equal(move(card(), 'requested', { at: 'later' }).ok, false)
})

test('activation needs every required system in sync, and a loaded sync list', () => {
  const ready = card({ status: 'ready-for-issue' })
  assert.equal(move(ready, 'activated').event.kind, 'activated')
  assert.match(move(card({ status: 'ready-for-issue', accessSystems: synced('housing') }), 'activated').errors[0], /dining/)
  assert.equal(move(card({ status: 'ready-for-issue', accessSystems: null }), 'activated').ok, false)
  assert.equal(move(card({ status: 'ready-for-issue', accessSystems: synced('library') }), 'activated', { rule: { requiredSystems: ['library'] } }).ok, true)
})

test('the production queue is counts by stage with a floor for small groups', () => {
  const queue = productionQueue(service)
  assert.deepEqual(Object.keys(queue), [...CARD_STAGES])
  assert.doesNotMatch(JSON.stringify(queue), /S1\d{6}|C\d{8}/)
})

test('waits are measured from the timestamps a credential carries, and an unrecorded measure says so', () => {
  const rows = Array.from({ length: 6 }, (_, index) => ({ studentId: `S${index}`, issuedAt: '2026-10-01T00:00:00.000Z', lastSyncedAt: index < 5 ? `2026-10-0${index + 2}T00:00:00.000Z` : null }))
  const waits = waitTimes(eventsFromCredentials(rows), '2026-10-20T00:00:00Z')
  assert.equal(waits.sync.recorded, true)
  assert.equal(waits.sync.finished, 5)
  assert.equal(waits.sync.medianDays, 3)
  assert.equal(waits.sync.stillWaiting, 'fewer than 5')
  assert.equal(waits.sync.oldestWaitingDays, null)
  assert.deepEqual(waits.photo, { recorded: false })
  assert.deepEqual(waitTimes([], '2026-10-20T00:00:00Z').sync, { recorded: false })
})

test('a still-open wait counts up to the date asked about', () => {
  const events = Array.from({ length: 5 }, (_, index) => ({ studentId: `S${index}`, kind: 'photo_submitted', at: `2026-10-0${index + 1}T00:00:00Z` }))
  const waits = waitTimes(events, '2026-10-20T00:00:00Z')
  assert.equal(waits.photo.stillWaiting, 5)
  assert.equal(waits.photo.oldestWaitingDays, 19)
  assert.equal(waits.photo.finished, 0)
})
