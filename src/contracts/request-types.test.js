import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'
import { REQUEST_KINDS, REQUEST_TYPE_FIELDS, TICKET_WORK_UNIT, activeRequestTypes, requestTypeChangeProblems, requestTypeProblems, requestTypesProblems } from './request-types.js'

// Step 8.10.16: the request-type contract the college fills in during setup.
const words = (title, example) => ({ 'en-US': { title, ...(example ? { example } : {}) }, 'es-US': { title: `${title} (es)`, ...(example ? { example: `${example} (es)` } : {}) } })
const ASK = { id: 'dinner', kind: 'ask', words: words("What's for dinner", 'What is for dinner?'), source: 'dining.menu', feed: 'DINING_FEED_REF' }
const TICKET = { id: 'room-issue', kind: 'ticket', words: words('Room issue'), office: 'residence-life' }
const CHANGE = { id: 'housing', kind: 'change', words: words('Housing'), source: 'highered.housing.housing-preference' }
const RETIRED = { ...TICKET, id: 'it-help', words: words('IT help desk'), office: 'it', status: 'retired', retiredAt: '2026-12-20' }

test('an ask, a ticket and a change are valid, and so is an empty list (the college has none)', () => {
  for (const type of [ASK, TICKET, CHANGE, RETIRED]) assert.deepEqual(requestTypeProblems(type), [], type.id)
  assert.deepEqual(requestTypesProblems([ASK, TICKET, CHANGE, RETIRED]), [])
  assert.deepEqual(requestTypesProblems([]), [])
  assert.deepEqual(REQUEST_KINDS, ['ask', 'ticket', 'change'])
})

test('a type that fails the contract is refused with the reason', () => {
  const cases = [
    [{ ...TICKET, id: 'Room Issue' }, /id is lowercase/], [{ ...TICKET, kind: 'order' }, /kind is ask, ticket or change/],
    [{ ...TICKET, words: { 'en-US': { title: 'Room' } } }, /title is missing in es-US/], [{ ...ASK, words: { 'en-US': { title: 'x' }, 'es-US': { title: 'y', example: 'z' } } }, /example in en-US/],
    [{ ...TICKET, office: undefined }, /names the office/], [{ ...ASK, source: undefined }, /record or feed/], [{ ...ASK, feed: 'lowercase value' }, /setup reference name/],
    [{ ...CHANGE, source: 'highered.housing.nothing-here' }, /governed work unit/], [{ ...TICKET, source: 'highered.records.record-request' }, /service-ticket/],
    [{ ...TICKET, status: 'retired' }, /retired type records the date/], [{ ...TICKET, retiredAt: '2026-12-20' }, /only a retired type has a retired date/],
    [{ ...TICKET, feed: 'DINING_FEED_REF' }, /only an ask has a feed/], [null, /is a record/],
  ]
  for (const [type, pattern] of cases) assert.match(requestTypeProblems(type).join(' '), pattern, JSON.stringify(type)?.slice(0, 60))
})

test('a secret or an address cannot be kept in a type, and the shape is closed', () => {
  assert.match(requestTypeProblems({ ...ASK, apiKey: 'abc' }).join(' '), /apiKey is not a field/)
  assert.match(requestTypeProblems({ ...ASK, token: 'abc' }).join(' '), /token is not a field/)
  assert.match(requestTypeProblems({ ...ASK, source: 'https://user:pw@feed.example/menu' }).join(' '), /looks like a secret or an address/)
  assert.match(requestTypeProblems({ ...ASK, feed: 'DINING_TOKEN_REF' }).join(' '), /looks like a secret/)
  assert.deepEqual(REQUEST_TYPE_FIELDS, ['id', 'kind', 'status', 'words', 'office', 'source', 'feed', 'retiredAt'])
})

test('every language the college supports needs words', () => {
  assert.match(requestTypeProblems(TICKET, { languages: ['en-US', 'es-US', 'fr-FR'] }).join(' '), /missing in fr-FR/)
  assert.deepEqual(requestTypeProblems({ ...TICKET, words: { 'en-US': { title: 'Room issue' } } }, { languages: ['en-US'] }), [])
})

test('an id is used once across active and retired types, so a retired id is not reused', () => {
  assert.match(requestTypesProblems([TICKET, { ...TICKET, kind: 'change', source: CHANGE.source }]).join(' '), /an id is used once/)
  assert.match(requestTypesProblems([RETIRED, { ...TICKET, id: 'it-help' }]).join(' '), /an id is used once/)
  assert.match(requestTypesProblems({}).join(' '), /list/)
})

test('a change never deletes a type, never changes its kind and leaves a retired type as it was', () => {
  const before = [TICKET, RETIRED, ASK]
  assert.deepEqual(requestTypeChangeProblems(before, [{ ...TICKET, words: words('Room problem') }, RETIRED, ASK, CHANGE]), [], 'words may change and a type may be added')
  assert.deepEqual(requestTypeChangeProblems(before, [{ ...TICKET, status: 'retired', retiredAt: '2026-12-21' }, RETIRED, ASK]), [], 'retiring is allowed')
  assert.match(requestTypeChangeProblems(before, [TICKET, ASK]).join(' '), /it-help: a type is retired, never deleted/)
  assert.match(requestTypeChangeProblems(before, [{ ...TICKET, kind: 'change', source: CHANGE.source }, RETIRED, ASK]).join(' '), /keeps its kind/)
  assert.match(requestTypeChangeProblems(before, [TICKET, { ...RETIRED, status: 'active', retiredAt: undefined }, ASK]).join(' '), /retired type stays as it was/)
  assert.deepEqual(requestTypeChangeProblems([], [TICKET]), [], 'the first list has nothing to keep')
})

test('only active, valid types are offered, in the college\'s order; with none, nothing is offered', () => {
  assert.deepEqual(activeRequestTypes([ASK, RETIRED, { id: 'bad' }, CHANGE]).map((type) => type.id), ['dinner', 'housing'])
  assert.deepEqual(activeRequestTypes(undefined), [])
})

test('the ticket work unit is the one 8.10.19 adds, and the governed kinds the screen starts today are valid change types', () => {
  assert.equal(TICKET_WORK_UNIT, 'highered.support.service-ticket')
  const proposing = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.id === 'highered.housing.housing-preference' || unit.id === 'highered.academics.academic-plan')
  for (const unit of proposing) assert.deepEqual(requestTypeProblems({ id: unit.id.split('.').at(-1), kind: 'change', words: words(unit.id), source: unit.id }), [], unit.id)
})
