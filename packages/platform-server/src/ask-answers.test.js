import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'

const text = (en, es = en) => ({ 'en-US': { title: en, example: `${en}?` }, 'es-US': { title: es, example: `${es}?` } })
const TYPES = [
  { id: 'dinner', kind: 'ask', words: text("What's for dinner", 'La cena'), source: 'dining.menu', feed: 'DINING_FEED_REF' },
  { id: 'balance', kind: 'ask', words: text('My dining balance'), source: 'dining.plan-catalog' },
  { id: 'nowhere', kind: 'ask', words: text('Shuttle times'), source: 'transit.shuttle-times' },
]
const publish = (h) => h.call('admin-1', 'PUT', '/v1/platform/request-types', { body: { types: TYPES } })
const count = (h, type) => h.api.audit.query({ type }).length

test('a connected ask is answered from its read unit, names the source and the time, and creates no request', async () => {
  const h = createHarness({ apiOptions: { connectedFeeds: ['DINING_FEED_REF'], readHandlers: { 'highered.dining.menu': () => ({ found: true, menus: [{ location: 'Main hall', meal: 'dinner', items: [{ name: 'Soup' }, { name: 'Rice' }] }], notice: 'Labels are informational.' }) } } })
  assert.equal((await publish(h)).status, 200)
  const before = (await h.call('student-1', 'GET', '/v1/platform/proposals')).body.proposals.length
  const got = await h.call('student-1', 'GET', '/v1/platform/ask-answers/dinner')
  assert.equal(got.status, 200)
  const answer = got.body.answer
  assert.equal(answer.outcome, 'answered')
  assert.deepEqual(answer.source, { id: 'dining.menu', kind: 'feed', reference: 'DINING_FEED_REF' })
  assert.ok(Number.isFinite(Date.parse(answer.readAt)))
  assert.deepEqual(answer.facts, [{ label: 'Main hall · dinner', text: 'Soup, Rice' }])
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/proposals')).body.proposals.length, before)
  assert.equal(count(h, 'ask.answered'), 1)
  assert.ok(!JSON.stringify(h.api.audit.query({ type: 'ask.answered' })).includes('student-1'))
})

test('a feed that setup has not connected says so and nothing is made up', async () => {
  const h = createHarness({ apiOptions: { readHandlers: { 'highered.dining.menu': () => ({ found: false, message: 'No menu is published for that day, meal or place.' }) } } })
  await publish(h)
  const answer = (await h.call('student-1', 'GET', '/v1/platform/ask-answers/dinner')).body.answer
  assert.equal(answer.outcome, 'not-connected')
  assert.equal(answer.readAt, null)
  assert.equal(answer.facts, undefined)
})

test('a source with no service behind it is not connected, and a read that fails is unavailable', async () => {
  const h = createHarness({ apiOptions: { connectedFeeds: ['DINING_FEED_REF'], readHandlers: { 'highered.dining.menu': () => { throw new Error('feed down') } } } })
  await publish(h)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/ask-answers/nowhere')).body.answer.outcome, 'not-connected')
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/ask-answers/dinner')).body.answer.outcome, 'unavailable')
})

test('a feed with no menu published says nothing was found; an unknown or non-ask type is refused; only a student asks', async () => {
  const h = createHarness({ apiOptions: { connectedFeeds: ['DINING_FEED_REF'], readHandlers: { 'highered.dining.menu': () => ({ found: false, message: 'No menu is published for that day, meal or place.' }) } } })
  await publish(h)
  const none = (await h.call('student-1', 'GET', '/v1/platform/ask-answers/dinner')).body.answer
  assert.equal(none.outcome, 'nothing-found')
  assert.ok(none.message)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/ask-answers/missing')).status, 404)
  assert.equal((await h.call('registrar-1', 'GET', '/v1/platform/ask-answers/dinner')).status, 403)
})

test('a feed counts as connected when its named environment variable is set, and its value is never in the answer', async () => {
  const { createAskAnswers } = await import('./ask-answers.js')
  const type = { id: 'dinner', kind: 'ask', source: 'dining.menu', feed: 'DINING_FEED_REF' }
  const units = [{ id: 'highered.dining.menu', effect: 'read' }]
  const make = (env) => createAskAnswers({ requestTypes: { active: () => [type] }, performRead: async () => ({ status: 200, body: { data: { found: true, menus: [{ location: 'Hall', meal: 'dinner', items: [{ name: 'Soup' }] }] } } }), workUnits: units, env })
  assert.equal((await make({}).answer({ typeId: 'dinner' })).body.answer.outcome, 'not-connected')
  assert.equal((await make({ DINING_FEED_REF: '  ' }).answer({ typeId: 'dinner' })).body.answer.outcome, 'not-connected')
  const set = await make({ DINING_FEED_REF: 'sekret-value' }).answer({ typeId: 'dinner' })
  assert.equal(set.body.answer.outcome, 'answered')
  assert.ok(!JSON.stringify(set.body).includes('sekret-value'))
})
