import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { eventsModeratorModule, studentAffairsModule } from './index.js'
import { DECISION_MESSAGES } from './decisions-copy.js'
import { waitingDecisions } from './decisions-part.js'

// Step 8.14.27: the student-affairs Decisions screen: kinds, due time, audience size and screening beside the shared inbox.
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (preferences) => createHost({ modules: [eventsModeratorModule, studentAffairsModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const send = (store, title, body, audience = 'residents') => { store.setRole('events-moderator'); const sent = store.draftAnnouncement({ title, body, audience }); store.setRole('student-affairs'); store.navigate('inbox'); return sent }

test('the empty state names the kinds that arrive and how due time is set', () => {
  const store = host(); store.setRole('student-affairs'); store.navigate('inbox')
  const out = page(store)
  assert.match(out, /Nothing is waiting\. The requests that arrive here are announcement approvals/)
  assert.match(out, /due time that is set when it is sent/)
  assert.match(out, /Before you decide/)
})

test('each waiting item shows kind, due time, audience size and screening from the proposal fields', () => {
  const store = host()
  send(store, 'Hall notice', 'This hallway is unsafe <b>now</b>')
  send(store, 'Cookout', 'Join us.', 'all-students')
  const rows = waitingDecisions(store.getState())
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((row) => [row.kind, row.due, row.reach]), [['campus-announcement', { n: 2, unit: 'd' }, 183], ['campus-announcement', { n: 2, unit: 'd' }, 400]])
  const out = page(store)
  assert.match(out, /Announcement approval/); assert.match(out, /Due in 2 days/)
  assert.match(out, /Residents announcement · Reaches 183/); assert.match(out, /Reaches 400/)
  assert.match(out, /Screening: flagged for a closer look, 1 term\./); assert.match(out, /Screening: nothing flagged\./)
  assert.match(out, /Announcement approval: 2 requests/)
  assert.doesNotMatch(out, /<b>now/)
})

test('the assistant summarises and drafts a reason but never decides; the decision needs the approver reason', () => {
  const store = host()
  const sent = send(store, 'Hall notice', 'This hallway is unsafe')
  const before = JSON.stringify(store.getState().proposals)
  assert.equal(store.askDecisions().ok, true)
  const out = page(store)
  assert.match(out, /1 request is waiting; 1 was flagged by screening\./)
  assert.match(out, /Look closely at “Hall notice”: screening flagged 1 term\./)
  assert.match(out, /data-action="decisions-draft-reason"/)
  assert.match(out, /please reword the message and send it again/)
  assert.equal(JSON.stringify(store.getState().proposals), before)
  assert.equal(store.decide(sent.proposalId, 'reject', '').ok, false)
  assert.equal(store.getState().proposals.find((p) => p.id === sent.proposalId).status, 'pending')
  assert.equal(store.decide(sent.proposalId, 'reject', 'Reword the hallway claim').ok, true)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
  assert.equal(store.draftDecisionReason({ id: sent.proposalId, text: 'x' }).code, 'NOT_WAITING')
  assert.equal(store.draftDecisionReason({ id: 'nope', text: 'x' }).code, 'NOT_WAITING')
  store.setRole('events-moderator'); assert.equal(store.askDecisions().code, 'POLICY_DENIED')
})

test('other roles keep the shared inbox without the panel', () => {
  const store = host(); store.setRole('events-moderator'); store.navigate('announcements')
  assert.doesNotMatch(page(store), /Before you decide/)
})

test('the screen reads in Spanish with a message for every English one', () => {
  const store = host({ language: 'es-US', locale: 'es-ES' })
  send(store, 'Aviso', 'Este pasillo es unsafe'); store.askDecisions()
  const out = page(store)
  assert.match(out, /Antes de decidir/); assert.match(out, /Aprobación de anuncio/); assert.match(out, /Vence en 2 días/)
  assert.match(out, /1 solicitud está en espera; 1 fue marcada/)
  assert.doesNotMatch(out, /assist\.[a-z]/)
  assert.deepEqual(Object.keys(DECISION_MESSAGES['es-US']).sort(), Object.keys(DECISION_MESSAGES['en-US']).sort())
})
