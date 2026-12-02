import test from 'node:test'
import assert from 'node:assert/strict'
import { createPilotStore, interpret, minimizationFor, nextMoveFor } from './store.js'
import { CS_DEGREE, CS_SCHEDULE_OPTIONS, DEGREE_PROGRESS, SCHEDULE_OPTIONS, degreeFor, scheduleGroupFor, selectedOptionFor } from './data.js'
import { progressTotals } from './views-student.js'

const NOW = Date.parse('2026-10-18T14:00:00Z')
const makeStore = () => {
  let tick = 0
  return createPilotStore({ clock: () => new Date(NOW + (tick += 20_000)) })
}
const PROGRAM = 'Switch me to computer science and graduate by May 2029'

test('interpret maps utterances to the student scenarios', () => {
  assert.equal(interpret(PROGRAM), 'program-change')
  assert.equal(interpret('What do I owe?'), 'owe')
  assert.equal(interpret('Where is my request?'), 'status')
  assert.equal(interpret('What is left to graduate?'), 'left')
  assert.equal(interpret('anything else'), 'next')
  assert.equal(interpret('what needs my decision', 'advisor'), 'queue')
})

test('a program-change question drafts one proposal and never executes it', () => {
  const store = makeStore()
  assert.equal(store.ask(PROGRAM).ok, true)
  const mine = store.getState().proposals.filter((p) => p.subjectIsYou)
  assert.equal(mine.length, 1)
  assert.equal(mine[0].status, 'pending')
  assert.equal(store.getState().answer.kind, 'proposal')
  store.ask(PROGRAM)
  assert.equal(store.getState().proposals.filter((p) => p.subjectIsYou).length, 1, 'asking twice does not duplicate')
})

test('an answer that needs a withheld scope is blocked, then unblocked by granting it', () => {
  const store = makeStore()
  const blocked = store.ask('What do I owe?')
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'CONSENT_REQUIRED')
  assert.deepEqual(store.getState().answer.missing, ['ai-context:financial'])
  assert.equal(store.getState().lastAI, null, 'nothing was sent to the assistant')
  store.toggleConsent('ai-context:financial')
  assert.equal(store.ask('What do I owe?').ok, true)
  assert.deepEqual(store.getState().lastAI.sent, ['balanceDue', 'dueDate', 'aidStatus'])
})

test('guidance off falls back to a generic answer, not personal data', () => {
  const store = makeStore()
  store.toggleConsent('ai-context:guidance')
  assert.equal(nextMoveFor(store.getState()).personalised, false)
  store.ask('What should I do next?')
  assert.equal(store.getState().answer.kind, 'generic')
  assert.deepEqual(store.getState().lastAI.sent, [])
})

test('identity fields are always withheld from the assistant', () => {
  const { withheld } = minimizationFor(['ai-context:registration'])
  for (const field of ['name', 'studentId', 'email', 'dateOfBirth', 'healthRecords']) assert.ok(withheld.includes(field), field)
})

test('turning a scope off removes an answer that used it', () => {
  const store = makeStore()
  store.ask('Where is my request?')
  assert.ok(store.getState().answer)
  store.toggleConsent('ai-context:registration')
  assert.equal(store.getState().answer, null)
})

test('advisor approves with a reason; the student sees the decision and who opened the record', () => {
  const store = makeStore()
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  store.setRole('advisor')
  assert.equal(store.getState().route, 'inbox')
  assert.equal(store.selectProposal(id).ok, true)
  assert.equal(store.decide(id, 'approve', '  ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.decide(id, 'approve', 'Plan fits the degree map').ok, true)
  store.setRole('student')
  const proposal = store.getState().proposals.find((p) => p.id === id)
  assert.equal(proposal.status, 'approved')
  assert.equal(proposal.decision.reason, 'Plan fits the degree map')
  const entries = store.getState().accessLog.filter((entry) => entry.actor.startsWith('Dana'))
  assert.equal(entries.length, 2, 'the view and the decision are both logged')
  assert.ok(entries.every((entry) => entry.reason.length > 0 && entry.outcome === 'allowed'))
})

test('approval generates a new group of schedules showing Computer Science classes', () => {
  const store = makeStore()
  assert.deepEqual(scheduleGroupFor(store.getState()).options, SCHEDULE_OPTIONS)
  store.chooseOption('A')
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  assert.equal(scheduleGroupFor(store.getState()).generated, false, 'a pending request changes nothing')
  store.setRole('advisor')
  store.selectProposal(id)
  store.decide(id, 'approve', 'Plan fits the degree map')
  assert.match(store.getState().flash.text, /Computer Science schedule options were generated/)
  store.setRole('student')
  const group = scheduleGroupFor(store.getState())
  assert.equal(group.generated, true)
  assert.deepEqual(group.options, CS_SCHEDULE_OPTIONS)
  for (const option of group.options) {
    const codes = option.courses.map((course) => course.code)
    assert.ok(codes.includes('CS 1100') && codes.includes('CS 1200'), `${option.id} shows the classes the approved plan adds`)
    assert.ok(!codes.some((code) => /^(BIO|CHEM)/.test(code)), `${option.id} drops Biology classes that no longer apply`)
  }
  assert.equal(selectedOptionFor(store.getState()), null, 'the earlier Biology choice no longer applies')
  assert.match(nextMoveFor(store.getState()).title, /Computer Science schedule/)
  assert.equal(store.chooseOption('A').code, 'UNKNOWN_OPTION', 'a Biology option cannot be chosen any more')
  assert.equal(store.chooseOption('CS-B').ok, true)
  assert.equal(selectedOptionFor(store.getState()), 'CS-B')
  assert.ok(store.getState().proposals.find((p) => p.id === id).timeline.some((item) => /Schedule options generated/.test(item.label)))
})

test('approval also moves degree progress to the Computer Science degree map', () => {
  const store = makeStore()
  assert.deepEqual(degreeFor(store.getState()).groups, DEGREE_PROGRESS.groups)
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  assert.equal(degreeFor(store.getState()).changed, false, 'a pending request changes nothing')
  store.setRole('advisor')
  store.selectProposal(id)
  store.decide(id, 'approve', 'Plan fits the degree map')
  store.setRole('student')
  const degree = degreeFor(store.getState())
  assert.equal(degree.changed, true)
  assert.equal(degree.program, 'Computer Science B.S.')
  assert.match(degree.finish, /May 2029/)
  const credits = degree.remaining.reduce((n, course) => n + course.credits, 0)
  assert.equal(progressTotals(degree.groups).left, credits, 'the bars and the list of what is left agree')
  assert.equal(progressTotals(degree.groups).done, 18, 'the 18 credits the plan applies count as done')
  assert.equal(degree.remainingLabel, `${degree.remaining.length} courses · ${credits} credits`)
  for (const group of CS_DEGREE.groups) {
    const left = CS_DEGREE.remaining.filter((course) => course.group === group.label).reduce((n, course) => n + course.credits, 0)
    assert.equal(group.total - group.done, left, `${group.label} matches its remaining courses`)
  }
  store.ask('What is left to graduate?')
  const { answer } = store.getState()
  assert.equal(answer.title, degree.remainingLabel)
  assert.equal(answer.lines[0], 'Computer Science B.S.')
  assert.match(answer.lines[1], /Finish: May 2029/)
})

test('a declined program change leaves the current schedules alone', () => {
  const store = makeStore()
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  store.setRole('advisor')
  store.selectProposal(id)
  store.decide(id, 'reject', 'Not this term')
  store.setRole('student')
  assert.equal(scheduleGroupFor(store.getState()).generated, false)
})

test('a student cannot decide or open a proposal', () => {
  const store = makeStore()
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  assert.equal(store.decide(id, 'approve', 'self approval').code, 'POLICY_DENIED')
  assert.equal(store.selectProposal(id).code, 'POLICY_DENIED')
  assert.equal(store.getState().proposals.find((p) => p.id === id).status, 'pending')
})

test('withdrawing staff record access blocks the advisor, logs the denial and closes the request', () => {
  const store = makeStore()
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  store.toggleConsent('records-release')
  store.setRole('advisor')
  assert.equal(store.selectProposal(id).code, 'CONSENT_REQUIRED')
  assert.equal(store.getState().access.outcome, 'denied')
  assert.equal(store.decide(id, 'approve', 'Looks fine').code, 'CONSENT_WITHDRAWN')
  const proposal = store.getState().proposals.find((p) => p.id === id)
  assert.equal(proposal.status, 'closed')
  assert.equal(proposal.closedReason, 'CONSENT_WITHDRAWN')
  assert.ok(store.getState().accessLog.some((entry) => entry.outcome.startsWith('denied')))
})

test('other students\u2019 requests can be decided without touching the signed-in student\u2019s log', () => {
  const store = makeStore()
  const before = store.getState().accessLog.length
  store.setRole('advisor')
  store.selectProposal('prop-seed-1')
  store.decide('prop-seed-1', 'reject', 'Needs a lighter load')
  assert.equal(store.getState().proposals.find((p) => p.id === 'prop-seed-1').status, 'rejected')
  assert.equal(store.getState().accessLog.length, before)
})

test('a student can withdraw a pending request, and only their own', () => {
  const store = makeStore()
  store.ask(PROGRAM)
  const id = store.getState().proposals.find((p) => p.subjectIsYou).id
  assert.equal(store.withdrawRequest('prop-seed-1').ok, false)
  assert.equal(store.withdrawRequest(id).ok, true)
  assert.equal(store.getState().proposals.find((p) => p.id === id).status, 'withdrawn')
})

test('rapid asking is rate limited', () => {
  const store = createPilotStore({ clock: () => new Date(NOW) })
  let last
  for (let i = 0; i < 9; i += 1) last = store.ask('What should I do next?')
  assert.equal(last.code, 'RATE_LIMITED')
})

test('navigation is limited to the current role and unknown values are rejected', () => {
  const store = makeStore()
  assert.equal(store.navigate('inbox').ok, false)
  assert.equal(store.setRole('janitor').ok, false)
  assert.equal(store.setTheme('neon').ok, false)
  assert.equal(store.navigate('trust').ok, true)
})

test('reset restores the starting state and keeps the theme', () => {
  const store = makeStore()
  store.setTheme('access')
  store.ask(PROGRAM)
  store.reset()
  assert.equal(store.getState().proposals.filter((p) => p.subjectIsYou).length, 0)
  assert.equal(store.getState().theme, 'access')
})
