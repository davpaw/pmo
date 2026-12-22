import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { interpret } from './logic.js'
import { WHERE_MESSAGES } from './where-copy.js'
import { findRequests, ownRequests, whereAnswer } from './where-request.js'

// Step 8.30.4: "Where is my request?" is answered from the student's own requests only: who has each one, when it is due and what happens next.
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (language = 'en-US') => createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'UTC' } })
const prefs = (language) => ({ language, locale: language, timeZone: 'UTC' })
const proposals = [
  { id: 'a', status: 'awaiting_approval', workUnitIds: ['highered.housing.housing-preference'], intent: { goal: 'Housing preference: Hall B' }, expiresAt: '2026-10-25T15:30:00Z', decision: { requiredApprovals: [{ role: 'housing-coordinator' }] } },
  { id: 'b', status: 'rejected', workUnitIds: ['highered.student-aid.aid-appeal'], intent: { goal: 'Aid appeal' }, history: [{ status: 'rejected', at: '2026-10-01T10:00:00Z' }] },
  { id: 'c', status: 'drafted', workUnitIds: ['highered.academics.academic-plan'], intent: { goal: 'Switch to computer science' } },
  { id: 'x', subjectIsYou: false, status: 'awaiting_approval', intent: { goal: 'Someone else housing request CanaryPeer' }, workUnitIds: ['highered.housing.housing-preference'] },
]
const connected = (language, list = proposals) => ({ preferences: prefs(language), resources: { proposals: { status: 'loaded', data: { proposals: list } } } })
const text = (answer) => [answer.title, ...answer.lines, answer.note ?? ''].join(' | ')

test('asking in English returns the matching own request with who has it, when it is due and what happens next', () => {
  const answer = whereAnswer(connected('en-US'), 'Where is my housing request?', ['ai-context:registration'], 'now')
  assert.equal(answer.lines.length, 1)
  assert.match(answer.lines[0], /Housing preference: Hall B: with the housing coordinator\. A decision is due by .*Oct 25, 2026.*\. Next: the decision comes back to Requests/)
  assert.deepEqual(answer.action, { label: 'Open Requests', route: 'requests' })
})

test('asking in Spanish finds the same request in the student\'s language', () => {
  const answer = whereAnswer(connected('es-US'), '¿Dónde está mi solicitud de vivienda?', [], 'now')
  assert.equal(answer.lines.length, 1)
  assert.match(answer.lines[0], /está con la coordinación de alojamiento\. La decisión debe llegar antes del .*oct.*2026.*Qué sigue/i)
})

test('a general question lists every own request, open ones first, and never another student\'s', () => {
  for (const language of ['en-US', 'es-US']) {
    const answer = whereAnswer(connected(language), language === 'en-US' ? 'Where is my request?' : '¿Dónde está mi solicitud?', [], 'now')
    const shown = text(answer)
    assert.equal(answer.lines.length, 3)
    assert.doesNotMatch(shown, /CanaryPeer|Someone else/)
    assert.match(answer.lines[0], /Housing preference|Switch to computer science/)
    assert.match(answer.lines[2], /Aid appeal/, 'the decided request comes after the open ones')
  }
  assert.deepEqual(ownRequests(connected('en-US')).map((item) => item.id).sort(), ['a', 'b', 'c'])
})

test('more than three requests say how many more are on Requests', () => {
  const many = Array.from({ length: 5 }, (_, index) => ({ id: `m${index}`, status: 'awaiting_approval', intent: { goal: `Thing ${index}` } }))
  const answer = whereAnswer(connected('en-US', many), 'Where is my request?', [], 'now')
  assert.equal(answer.lines.length, 4)
  assert.equal(answer.lines[3], '2 more requests are on Requests.')
})

test('when none matches it says so and offers to start one, in both languages', () => {
  const en = whereAnswer(connected('en-US'), 'Where is my transcript request?', [], 'now')
  assert.equal(en.title, 'No matching request')
  assert.match(text(en), /None of your requests matches “transcript”\. You have 3 other requests/)
  assert.match(text(en), /I can help you start one/)
  assert.deepEqual(en.action, { label: 'Start a request', route: 'requests' })
  const es = whereAnswer(connected('es-US'), '¿Dónde está mi solicitud de expediente?', [], 'now')
  assert.match(text(es), /Ninguna de sus solicitudes coincide con «expediente»/)
  assert.match(text(es), /Puedo ayudarle a iniciar una/)
  assert.equal(es.action.route, 'requests')
  const none = whereAnswer(connected('en-US', []), 'Where is my request?', [], 'now')
  assert.match(text(none), /You have no requests yet\./); assert.equal(none.action.label, 'Start a request')
})

test('a request that is not the student\'s own is never matched, even when the words fit it exactly', () => {
  const state = connected('en-US')
  assert.deepEqual(findRequests(state, 'CanaryPeer').found, [])
  assert.doesNotMatch(text(whereAnswer(state, 'Someone else housing request', [], 'now')), /CanaryPeer/)
})

test('each decided status says what happens next and carries its date', () => {
  const state = connected('en-US', [
    { id: 'd', status: 'executed', intent: { goal: 'Bravo form' }, history: [{ status: 'executed', at: '2026-10-02T10:00:00Z' }] },
    { id: 'e', status: 'expired', intent: { goal: 'Charlie form' }, expiresAt: '2026-10-03T10:00:00Z' },
    { id: 'f', status: 'approved', intent: { goal: 'Alpha form' } },
    { id: 'g', status: 'withdrawn', intent: { goal: 'Delta form' } },
  ])
  const lines = ['Alpha form', 'Bravo form', 'Charlie form', 'Delta form'].map((name) => whereAnswer(state, `Where is my ${name.split(' ')[0]} request?`, [], 'now').lines[0])
  assert.match(lines[0], /Alpha form: approved, and with you\. Next: confirm it on Requests/)
  assert.ok(lines.some((line) => /Bravo form: done on .*Oct 2, 2026.*Next: there is nothing more to do/.test(line)))
  assert.ok(lines.some((line) => /Charlie form: no decision came in time \(it lapsed .*Oct 3, 2026/.test(line)))
  assert.ok(lines.some((line) => /Delta form: you withdrew it/.test(line)))
})

test('questions are routed to the answer in both languages, including a request about a topic', () => {
  for (const question of ['Where is my request?', 'Where is my housing request?', 'What is the status of my aid request?', '¿Dónde está mi solicitud?', '¿Dónde está mi solicitud de vivienda?', 'Estado de mi solicitud de ayuda']) assert.equal(interpret(question), 'status', question)
  assert.equal(interpret('Where am I assigned to live?'), 'where')
  assert.equal(interpret('Set my dorm preferences'), 'dorm')
})

test('the demonstration answers from the student\'s own requests and shows another student\'s never', () => {
  const store = host()
  store.ask('Switch me to computer science and graduate by May 2029')
  store.ask('Where is my program request?')
  const answer = store.getState().answer
  assert.equal(answer.kind, 'status')
  assert.match(answer.lines[0], /Program change: Biology to Computer Science: with your advisor\. A decision is due by .*Oct 18, 2026.*6:00 PM/)
  const page = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(page, /Jordan Lee|Sam Patel|Credit overload/)
  store.ask('Where is my credit overload request?')
  assert.equal(store.getState().answer.title, 'No matching request')
  assert.doesNotMatch(renderAppHtml(store.getState(), store.meta), /Jordan Lee|Credit overload: 19/)
})

test('a request title from the record is escaped, and the answer reads nothing it did not get', () => {
  const answer = whereAnswer(connected('en-US', [{ id: 'z', status: 'awaiting_approval', intent: { goal: '<img src=x onerror=alert(1)>' } }]), 'Where is my request?', [], 'now')
  assert.match(answer.lines[0], /<img/, 'the model keeps the record as text; the shell escapes it once')
  assert.equal(whereAnswer({ preferences: prefs('en-US'), resources: {} }, 'Where is my request?', [], 'now').title, 'No matching request')
})

test('both languages have the same keys and no message is empty', () => {
  assert.deepEqual(Object.keys(WHERE_MESSAGES['en-US']).sort(), Object.keys(WHERE_MESSAGES['es-US']).sort())
  for (const language of Object.keys(WHERE_MESSAGES)) for (const [key, message] of Object.entries(WHERE_MESSAGES[language])) assert.ok(message.trim(), `${language} ${key}`)
})
