import test from 'node:test'
import assert from 'node:assert/strict'
import { REQUEST_FEED_ROTATION, REQUEST_TYPES_PROMPTS as P, REQUEST_TYPES_SHAPE, requestTypesSetupAdapter as adapter } from './request-types-adapter.js'
import { requestTypesProblems } from '../../../src/contracts/request-types.js'

// Step 8.10.16: setup records the college's request types, refuses any that fail the contract, and never deletes or reuses an id.
const words = (title, example) => ({ 'en-US': { title, ...(example ? { example } : {}) }, 'es-US': { title: `${title} (es)`, ...(example ? { example: `${example} (es)` } : {}) } })
const TICKET = { id: 'room-issue', kind: 'ticket', office: 'residence-life', words: words('Room issue') }
const ASK = { id: 'dinner', kind: 'ask', source: 'dining.menu', feed: 'DINING_FEED_REF', words: words('Dinner', 'What is for dinner?') }
const RETIRED = { id: 'it-help', kind: 'ticket', office: 'it', status: 'retired', retiredAt: '2026-12-20', words: words('IT help') }
const answers = (types, extra = {}) => ({ [P.types]: JSON.stringify(types), [P.current]: '[]', [P.owner]: 'registrar', [P.confirmed]: 'confirmed', [P.offices]: 'residence-life, it', [P.officeRoles]: 'residence-life=housing-coordinator, it=support-coach', [P.feeds]: 'DINING_FEED_REF', ...extra })
const run = (types, extra) => ({ answers: answers(types, extra) })

test('the shipped example is a valid list', () => { assert.deepEqual(requestTypesProblems(JSON.parse(REQUEST_TYPES_SHAPE)), []) })

test('setup asks for the list, the current list, the approving office and its confirmation, then offices and feeds only when needed', () => {
  assert.deepEqual(adapter.getPrompts({ answers: {} }).map((prompt) => prompt.id), [P.types, P.current, P.owner, P.confirmed])
  const base = { [P.types]: '[]', [P.current]: '[]', [P.owner]: 'registrar', [P.confirmed]: 'confirmed' }
  assert.deepEqual(adapter.getPrompts({ answers: base }), [])
  assert.deepEqual(adapter.getPrompts({ answers: { ...base, [P.types]: JSON.stringify([TICKET, ASK]) } }).map((prompt) => prompt.id), [P.offices, P.officeRoles, P.retention, P.feeds])
  assert.deepEqual(adapter.getPrompts({ answers: { ...base, [P.types]: JSON.stringify([ASK]) } }).map((prompt) => prompt.id), [P.feeds])
})

test('with no type recorded, setup is configured and says a student is offered none', () => {
  const { resources, errors } = adapter.install(run([], { [P.offices]: '', [P.feeds]: '' }))
  assert.equal(errors, undefined); assert.equal(resources.status, 'none-recorded'); assert.deepEqual(resources.requestTypes, [])
  assert.match(resources.instructions, /offered none and nothing is made up/)
})

test('setup records the types, offices and feed reference names, and says how a feed credential is rotated, holding no secret', () => {
  const { resources } = adapter.install(run([TICKET, ASK, RETIRED]))
  assert.equal(resources.status, 'recorded'); assert.equal(resources.requestTypes.length, 3)
  assert.deepEqual(resources.offices, ['residence-life', 'it']); assert.deepEqual(resources.feedReferences, ['DINING_FEED_REF'])
  assert.deepEqual(resources.credentialReferences, {}); assert.deepEqual(resources.envKeys, ['DINING_FEED_REF'])
  assert.match(resources.instructions, /PUT \/v1\/platform\/request-types/); assert.match(resources.instructions, /institution administrator publishes/)
  assert.match(resources.instructions, /rotate it/); assert.match(resources.instructions, /revoke the old one/); assert.equal(REQUEST_FEED_ROTATION.includes('records only that name'), true)
})

test('service tickets: setup records the staff roles per office and the retention period, defaults it to 12 months, and refuses a bad one', () => {
  const ok = adapter.install(run([TICKET, ASK]))
  assert.deepEqual(ok.resources.officeRoles, { 'residence-life': ['housing-coordinator'], it: ['support-coach'] }); assert.equal(ok.resources.retentionMonths, 12)
  assert.match(ok.resources.instructions, /personal data/); assert.match(ok.resources.instructions, /no model reads one/); assert.match(ok.resources.instructions, /12 months when none is entered/); assert.match(ok.resources.instructions, /service-ticket-settings/)
  assert.equal(adapter.install(run([TICKET, ASK], { [P.retention]: '24' })).resources.retentionMonths, 24)
  assert.equal(adapter.install(run([ASK], { [P.offices]: '', [P.officeRoles]: '' })).resources.retentionMonths, null, 'no ticket type, no ticket settings')
  const errors = (extra) => adapter.install(run([TICKET, ASK], extra)).errors?.join(' ') ?? ''
  assert.match(errors({ [P.retention]: '0' }), /whole number of months/); assert.match(errors({ [P.retention]: '1.5' }), /whole number of months/); assert.match(errors({ [P.retention]: 'x' }), /whole number of months/)
  assert.match(errors({ [P.officeRoles]: 'it=support-coach' }), /name the staff roles that read tickets for residence-life/)
  assert.match(errors({ [P.officeRoles]: 'residence-life' }), /office=role pairs/)
  assert.match(errors({ [P.officeRoles]: 'residence-life=HousingLead' }), /staff role/)
  assert.doesNotMatch(adapter.install(run([TICKET, RETIRED], { [P.officeRoles]: 'residence-life=housing-coordinator' })).errors?.join(' ') ?? '', /it:/, 'a retired type needs no roles')
})

test('a type that fails the contract is refused with the reason', () => {
  const errors = (types, extra) => adapter.install(run(types, extra)).errors?.join(' ') ?? ''
  assert.match(errors([{ ...TICKET, id: 'Room Issue' }]), /id is lowercase/)
  assert.match(errors([{ ...TICKET, words: { 'en-US': { title: 'Room' } } }]), /missing in es-US/)
  assert.match(errors([{ ...TICKET, office: undefined }]), /names the office/)
  assert.match(errors([{ ...ASK, token: 'abc' }]), /token is not a field/)
  assert.match(errors([ASK, ASK]), /an id is used once/)
  assert.match(adapter.install({ answers: { ...answers([]), [P.types]: 'not json' } }).errors.join(' '), /JSON list/)
  assert.match(errors([TICKET], { [P.offices]: 'it' }), /residence-life is not in the list of offices/)
  assert.match(errors([ASK], { [P.feeds]: 'dining feed' }), /not an environment variable name/)
  assert.match(errors([ASK], { [P.feeds]: 'OTHER_FEED' }), /DINING_FEED_REF is not in the list/)
  assert.match(adapter.install(run([TICKET], { [P.owner]: '' })).errors.join(' '), /approves the request types/)
  assert.match(adapter.install(run([TICKET], { [P.confirmed]: '' })).errors.join(' '), /must confirm/)
})

test('a type is never deleted, never changes kind, and a retired id is not reused', () => {
  const errors = (types, current) => adapter.install(run(types, { [P.current]: JSON.stringify(current) })).errors?.join(' ') ?? ''
  assert.equal(errors([TICKET, ASK, RETIRED], [TICKET, RETIRED]), '', 'a type may be added')
  assert.match(errors([TICKET], [TICKET, RETIRED]), /it-help: a type is retired, never deleted/)
  assert.equal(errors([{ ...TICKET, status: 'retired', retiredAt: '2026-12-21' }, RETIRED], [TICKET, RETIRED]), '', 'retiring is allowed')
  assert.match(errors([{ ...TICKET, kind: 'ask', source: 'x.y', words: words('R', 'r') }, RETIRED], [TICKET, RETIRED]), /keeps its kind/)
  assert.match(errors([TICKET, { ...RETIRED, status: 'active', retiredAt: undefined }], [TICKET, RETIRED]), /stays as it was/)
  assert.match(errors([TICKET, RETIRED, { ...ASK, id: 'it-help' }], [TICKET, RETIRED]), /an id is used once/)
  assert.match(errors([TICKET], 'oops'), /current list|JSON list/)
})
