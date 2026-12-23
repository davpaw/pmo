import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { committeeModule, curriculumLeadModule, deanModule, programsData } from './index.js'
import { PROGRAMS_DECISION_MESSAGES } from './decisions-copy.js'
import { ageOf, dueIn, dueMs, fromDemoProposal, fromServerProposal } from './decisions-model.js'
import { renderServerDecisions } from './decisions-view.js'
import { html, toHtml } from '@highered/shared-ui'

// Step 8.21.10: the curriculum-committee and dean Decisions screen.
const REAL_NOW = Date.now()
const clock = () => new Date(REAL_NOW)
const modules = [curriculumLeadModule, committeeModule, deanModule]
const open = (preferences) => createHost({ modules, clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const SMALL = 'CR-100'
const LARGE = 'CR-102'
const queued = (revision = SMALL, role = 'curriculum-committee', preferences) => {
  const store = open(preferences)
  const sent = store.requestReview(revision)
  assert.equal(sent.ok, true)
  as(store, role).navigate('inbox')
  return { store, id: sent.proposalId }
}
const text = (out) => out.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ')

test('the two languages hold exactly the same message keys, and the nav and the title use one name', () => {
  assert.deepEqual(Object.keys(PROGRAMS_DECISION_MESSAGES['es-US']).sort(), Object.keys(PROGRAMS_DECISION_MESSAGES['en-US']).sort())
  const store = as(open(), 'curriculum-committee')
  assert.equal(store.meta.routes['curriculum-committee'][0].label.messages['en-US'], 'Decisions')
  const out = page(store)
  assert.match(out, /<h1[^>]*>Decisions<\/h1>/)
  assert.doesNotMatch(out, /Needs your decision/)
})

test('the empty inbox says what arrives, how it is ordered and shows a labelled example, not a bare zero', () => {
  const store = as(open(), 'curriculum-committee')
  store.navigate('inbox')
  const out = page(store)
  assert.match(out, /Nothing is waiting for you/)
  assert.match(out, /Changes to program requirements that the review rule sends to your role arrive here, soonest due first/)
  assert.match(out, /data-decision-example/)
  assert.match(out, /Example of a request \(not a real one\)/)
  assert.match(out, /cannot be decided/)
  assert.doesNotMatch(out, /data-action="select-proposal"/, 'the example is never selectable')
  assert.doesNotMatch(out, /data-form="decide"/, 'the example has no decision form')
  assert.match(out, /Opening a request is recorded in the audit log/, 'the logging notice is on the screen before any request opens')
})

test('a row names the program, course, kind, who asked, how many are affected, why it came here, when it is due and how long it has waited', () => {
  const { store } = queued(SMALL)
  const out = text(page(store))
  assert.match(out, /1 request is waiting for you/)
  assert.match(out, /Kind of change: Requirement change/)
  assert.match(out, /Program: Emergency Medicine/)
  assert.match(out, /Course: \S+/)
  assert.match(out, /Revision: CR-100/)
  assert.match(out, /Students newly affected: (fewer than 5 students|\d+ students?)/)
  assert.match(out, /Asked by: Curriculum lead/)
  assert.match(out, /Why it came to you: The change newly affects .* below the dean’s point of 10 students, so the curriculum committee reviews it\./)
  assert.match(out, /Due [A-Z][a-z]{2} \d+, \d{4}, .* \(in 7 days\)/)
  assert.match(out, /Waiting less than an hour/)
  assert.doesNotMatch(out, /undefined|\[object Object\]|NaN/)
})

test('the dean sees the same screen, and a change at the dean’s point says so', () => {
  const { store } = queued(LARGE, 'dean')
  const out = text(page(store))
  assert.match(out, /<h1/.test(page(store)) ? /Decisions/ : /x^/)
  assert.match(out, /at or above the dean’s point of 10 students, so the dean reviews it/)
  assert.doesNotMatch(out, /Program: undefined/)
  const every = open(); every.setRole('dean'); assert.equal(every.setDeanFrom(0).ok, true)
  as(every, 'curriculum-lead'); const sent = every.requestReview(SMALL); assert.equal(sent.approval.approverRole, 'dean')
  as(every, 'dean').navigate('inbox')
  assert.match(text(page(every)), /every change goes to the dean/)
})

test('opening a request shows the effect and the logging notice before the plan, and logs the opening', () => {
  const { store, id } = queued(SMALL)
  const before = store.getState().ledger.length
  assert.equal(store.selectProposal(id).ok, true)
  assert.equal(store.getState().ledger.length, before + 1, 'opening is recorded')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  const out = page(store)
  const effect = out.indexOf('Effect on students'), notice = out.indexOf('data-logging-notice'), plan = out.indexOf('<details class="ds-decision__details"')
  assert.ok(effect > 0 && notice > effect && plan > notice, 'effect, then the logging notice, then the plan')
  assert.doesNotMatch(out.slice(plan, plan + 40), /open/, 'the plan stays closed until the person opens it')
  assert.match(text(out), /This screen shows counts of students, never their plans\. If a student’s plan is opened, the student can see that you opened it\./)
  assert.match(text(out), /Students in the program/)
  assert.match(text(out), /Would newly need it/)
  assert.match(text(out), /Counts under 5 are shown as a band, never as a list of students/)
  assert.doesNotMatch(out, /\bS-\d|studentId/)
})

test('a decision needs a reason and the person’s own confirmation; nothing is decided by drafting', () => {
  const { store, id } = queued(SMALL)
  store.selectProposal(id)
  const out = page(store)
  assert.match(out, /<form class="ds-decision__form" data-form="decide"/)
  assert.match(out, /<textarea[^>]*name="reason"[^>]*required/)
  assert.match(out, /Nothing is decided until you choose Approve or Decline/)
  assert.equal(store.decide(id, 'approve', '  ').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.getState().proposals.find((p) => p.id === id).status, 'pending')
  // The assistant's draft: labelled, says it decides nothing, and fills only the reason box when asked.
  assert.match(text(out), /Assistant draft/)
  assert.match(text(out), /It decides nothing: you choose, you give the reason and you confirm\./)
  assert.match(text(out), /Where it stands: waiting for a decision from the Curriculum committee, requested/)
  assert.match(text(out), /Summary: .* Students affected: .* Rule that routed it: /)
  assert.match(text(out), /Proposed: approve, with the reason below\. You may change it or choose otherwise\./)
  const reason = /data-action="programs-use-draft" data-reason="([^"]+)"/.exec(out)?.[1]
  assert.ok(reason, 'the drafted reason is offered')
  const field = { value: '', focus() { this.focused = true } }
  const el = { dataset: { reason: 'Drafted reason' }, closest: () => ({ querySelector: (selector) => (selector === 'textarea' ? field : null) }) }
  const before = store.getState().ledger.length
  assert.equal(store.meta.bindings.click['programs-use-draft'](store, el).ok, true)
  assert.equal(field.value, 'Drafted reason')
  assert.equal(store.getState().proposals.find((p) => p.id === id).status, 'pending', 'using the draft decides nothing')
  assert.equal(store.getState().ledger.length, before, 'and records nothing')
  assert.match(out, /<button type="submit"[^>]*name="decision" value="approve"/)
  assert.match(out, /<button type="submit"[^>]*name="decision" value="reject"/)
  assert.match(out, /name="decision" value="ask"[^>]*disabled/, 'asking for more has no governed path, so it is shown and disabled')
  assert.match(text(out), /Asking for more information is not available yet/)
  // The person confirms by submitting the form.
  assert.equal(store.meta.bindings.submit.decide(store, { dataset: { id }, elements: { reason: { value: 'Few students, clear benefit' } } }, { submitter: { value: 'approve' } }).ok, true)
  assert.equal(store.getState().proposals.find((p) => p.id === id).status, 'approved')
})

test('the screen is Spanish with the same keys, and dates and counts follow the person’s locale', () => {
  const { store, id } = queued(SMALL, 'curriculum-committee', { language: 'es-US', locale: 'es-US', timeZone: 'America/New_York' })
  store.selectProposal(id)
  const out = text(page(store))
  assert.match(out, /Decisiones/)
  assert.match(out, /1 solicitud espera su decisión/)
  assert.match(out, /Tipo de cambio: Cambio de requisito/)
  assert.match(out, /Por qué llegó a usted: El cambio impone un nuevo requisito a/)
  assert.match(out, /Vence el \d+ \w+ \d{4}|Vence el \w+\.? \d+/)
  assert.match(out, /Borrador del asistente/)
  assert.match(out, /Motivo \(obligatorio; el solicitante puede verlo\)/)
  assert.doesNotMatch(out, /Needs your decision|Nothing is waiting|Approve\b/)
})

test('the model reads only fields the source holds: a server proposal with a bare summary shows not provided, never a guess', () => {
  const bare = fromServerProposal({ id: 'p1', status: 'awaiting_approval', workUnitIds: ['highered.programs.requirement-change'], revision: 'r1', createdAt: '2026-12-10T10:00:00.000Z', decision: { requiredApprovals: [{ role: 'curriculum-committee' }] } })
  assert.deepEqual([bare.program, bare.course, bare.affected, bare.dueAt, bare.threshold, bare.askedBy], [null, null, null, null, null, null])
  assert.equal(bare.kind, 'requirement-change')
  assert.equal(bare.reviewerRole, 'curriculum-committee')
  const full = fromServerProposal({
    id: 'p2', status: 'awaiting_approval', workUnitIds: ['highered.programs.requirement-change'], revision: 'r2', createdAt: '2026-12-10T10:00:00.000Z',
    steps: [{ workUnitId: 'highered.programs.requirement-change', payload: { revisionId: 'CR-100' } }], rationale: 'Add a seminar', facts: { requestedBy: { id: 'lead-7' }, server: { programs: { newlyRequired: 3 } } },
    approvalTasks: [{ status: 'open', role: 'curriculum-committee', dueAt: '2026-12-12T10:00:00.000Z' }], effects: [{ kind: 'record', note: 'It is saved here.' }],
    decision: { requiredApprovals: [{ role: 'curriculum-committee' }] },
  })
  assert.deepEqual([full.reference, full.affected, full.askedBy, full.change], ['CR-100', 3, 'lead-7', 'Add a seminar'])
  assert.equal(Date.parse('2026-12-12T10:00:00.000Z'), full.dueAt)
  const now = Date.parse('2026-12-11T12:00:00.000Z')
  assert.deepEqual(ageOf(full, now), { value: -1, unit: 'day' })
  assert.deepEqual(dueIn(full, now), { value: 22, unit: 'hour', overdue: false })
  assert.equal(dueIn(full, Date.parse('2026-12-14T10:00:00.000Z')).overdue, true)
  assert.equal(dueIn(bare, now), null)
  assert.deepEqual([dueMs('2h'), dueMs('7d'), dueMs('soon')], [7_200_000, 604_800_000, null])
})

test('the connected list shows server fields only, bands a small count, offers a form only on a current read, and keeps the not-provided state', () => {
  const state = { preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' } }
  const proposal = {
    id: 'srv-1', status: 'awaiting_approval', workUnitIds: ['highered.programs.requirement-change'], revision: 'r9', createdAt: '2026-12-10T10:00:00.000Z',
    steps: [{ workUnitId: 'highered.programs.requirement-change', payload: { revisionId: 'SRV-REV' } }], rationale: 'Add a seminar', facts: { requestedBy: { id: 'lead-7' }, server: { programs: { newlyRequired: 3 } } },
    approvalTasks: [{ status: 'open', role: 'curriculum-committee', dueAt: '2026-12-12T10:00:00.000Z' }], decision: { requiredApprovals: [{ role: 'curriculum-committee' }] },
    effects: [{ kind: 'outbox', recipient: 'the registrar', system: 'the student information system', target: 'the catalog' }],
  }
  const now = Date.parse('2026-12-11T12:00:00.000Z')
  const current = text(toHtml(renderServerDecisions(state, [proposal], { decisions: true, now })))
  assert.match(current, /Revision: SRV-REV/)
  assert.match(current, /Students newly affected: fewer than 5 students/)
  assert.doesNotMatch(current, /Students newly affected: 3/)
  assert.match(current, /Asked by: lead-7/)
  assert.match(current, /Due Dec 12, 2026, 10:00 AM \(in 22 hours\)/)
  assert.match(current, /HigherEd records the decision and sends an action package to the registrar/)
  assert.doesNotMatch(current, /Program: /, 'the server inbox holds no program name, so none is invented')
  const markup = toHtml(renderServerDecisions(state, [proposal], { decisions: true, now }))
  assert.match(markup, /data-form="programs-decision" data-id="srv-1" data-revision="r9"/)
  assert.match(markup, /name="rationale"/)
  const stale = toHtml(renderServerDecisions(state, [proposal], { decisions: false, now }))
  assert.doesNotMatch(stale, /data-form="programs-decision"/)
  const none = text(toHtml(renderServerDecisions(state, [], { decisions: true, now })))
  assert.match(none, /Nothing is waiting for you/)
  assert.match(none, /Requests to change what a program requires arrive here/)
  assert.doesNotMatch(none, /Example of a request/, 'no demonstration example is drawn from server data')
  assert.match(text(toHtml(renderServerDecisions(state, [], { decisions: false, now }))), /Server records are unavailable, so no requests are shown\. This does not mean nothing is waiting\./)
})

test('the demonstration data holds the structured facts the screen formats', () => {
  const { store, id } = queued(SMALL)
  const proposal = store.getState().proposals.find((p) => p.id === id)
  const item = fromDemoProposal(proposal)
  assert.equal(item.reference, SMALL)
  assert.equal(item.program, programsData().revision(SMALL).majorName)
  assert.equal(item.threshold, 10)
  assert.equal(item.escalated, false)
  assert.equal(typeof item.affected, 'number')
  assert.ok(item.dueAt > item.requestedAt)
})
