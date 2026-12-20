import test from 'node:test'
import assert from 'node:assert/strict'
import { KINDS } from './requests-model.js'
import { KIND_RULES, REQUEST_KINDS, TICKET_WORK_UNIT, offeredTypes, typeProblems } from './request-types.js'

// Step 8.10.14: the decision on what a request is and who defines the types, kept as checks.
const words = (title, example) => ({ 'en-US': { title, example }, 'es-US': { title: `${title} (es)`, example: `${example} (es)` } })
const ASK = { id: 'dinner', kind: 'ask', words: words("What's for dinner", 'What is for dinner?'), source: 'dining.menu' }
const TICKET = { id: 'room-issue', kind: 'ticket', words: words('Room issue', 'My room has a problem'), office: 'residence-life' }
const CHANGE = { id: 'housing', kind: 'change', words: words('Housing', 'Change my housing'), source: 'highered.housing.housing-preference' }

test('there are three kinds, and only an ask creates no record about the student', () => {
  assert.deepEqual(REQUEST_KINDS, ['ask', 'ticket', 'change'])
  assert.deepEqual(Object.entries(KIND_RULES).filter(([, rule]) => !rule.createsRecord).map(([kind]) => kind), ['ask'])
  assert.deepEqual(Object.entries(KIND_RULES).filter(([, rule]) => rule.decidedByPerson).map(([kind]) => kind), ['change'])
})

test('a valid ask, ticket and change have no problems', () => {
  for (const type of [ASK, TICKET, CHANGE]) assert.deepEqual(typeProblems(type), [], type.id)
})

test('every governed kind the screen starts today is a change type with a governed work unit', () => {
  for (const kind of KINDS) assert.deepEqual(typeProblems({ id: kind.id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), kind: 'change', words: words(kind.id, kind.id), source: kind.unit }), [], kind.id)
})

test('each kind needs what the decision says it needs', () => {
  assert.match(typeProblems({ ...TICKET, office: undefined }).join(' '), /office/)
  assert.match(typeProblems({ ...ASK, source: undefined }).join(' '), /record or feed/)
  assert.match(typeProblems({ ...CHANGE, source: 'not a unit' }).join(' '), /work unit/)
  assert.match(typeProblems({ ...ASK, words: { 'en-US': { title: 'x', example: '' }, 'es-US': { title: 'y', example: 'z' } } }).join(' '), /example in en-US/)
  assert.match(typeProblems({ ...TICKET, words: { 'en-US': { title: 'Room' } } }).join(' '), /title is missing in es-US/)
  assert.match(typeProblems({ ...TICKET, kind: 'order' }).join(' '), /kind/)
  assert.deepEqual(typeProblems({ ...TICKET, source: TICKET_WORK_UNIT }), [])
  assert.match(typeProblems({ ...TICKET, source: 'highered.records.record-request' }).join(' '), /service-ticket/)
})

test('a request type holds no secret', () => {
  assert.match(typeProblems({ ...ASK, apiKey: 'abc' }).join(' '), /no secret/)
})

test('a retired type is not offered, keeps its id, and records when it was retired', () => {
  assert.match(typeProblems({ ...TICKET, status: 'retired' }).join(' '), /date it was retired/)
  const retired = { ...TICKET, status: 'retired', retiredAt: '2026-12-20' }
  assert.deepEqual(typeProblems(retired), [])
  assert.deepEqual(offeredTypes([ASK, retired, CHANGE]).map((type) => type.id), ['dinner', 'housing'])
  assert.deepEqual(offeredTypes(undefined), [], 'with none recorded nothing is offered and nothing is made up')
  assert.deepEqual(offeredTypes([{ id: 'bad' }]), [])
})
