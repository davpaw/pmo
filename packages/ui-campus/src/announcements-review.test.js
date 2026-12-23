import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { eventsModeratorModule, studentAffairsModule } from './index.js'
import { ANNOUNCEMENT_MESSAGES } from './announcements-copy.js'
import { announcementRequests, approvedThisWeek } from './announcements-part.js'

// Step 8.14.26: the student-affairs Announcements screen: requests with status, audience, reach and screening; decisions only in Decisions.
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (preferences) => createHost({ modules: [eventsModeratorModule, studentAffairsModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const send = (store, title, body, audience = 'residents') => { store.setRole('events-moderator'); const sent = store.draftAnnouncement({ title, body, audience }); store.setRole('student-affairs'); store.navigate('announcements'); return sent }

test('an empty screen explains the role and shows one heading', () => {
  const store = host(); store.setRole('student-affairs'); store.navigate('announcements')
  const out = page(store)
  assert.match(out, /wait here for your decision/)
  assert.match(out, /No announcement has been sent to student affairs yet/)
  assert.equal((out.match(/<h2[^>]*>Announcements<\/h2>/g) ?? []).length, 1)
  assert.doesNotMatch(out, /<h3[^>]*>Announcements<\/h3>/)
  assert.doesNotMatch(out, /has been drafted/)
  assert.doesNotMatch(out, /data-form="announcement"/)
})

test('requests list status, audience, reach and the screening result from the proposal', () => {
  const store = host()
  send(store, 'Hall notice', 'This hallway is unsafe <b>now</b>')
  const rows = announcementRequests(store.getState())
  assert.equal(rows.length, 1)
  assert.equal(rows[0].reach, 183); assert.equal(rows[0].risk, 'low'); assert.equal(rows[0].terms, 1)
  const out = page(store)
  assert.match(out, /Awaiting a decision/)
  assert.match(out, /Residents announcement · reaches 183/)
  assert.match(out, /Screening: flagged for a closer look, 1 term\./)
  assert.match(out, /As students see it/)
  assert.match(out, /1 waiting · 0 approved · 0 declined/)
  assert.match(out, /&lt;b&gt;now&lt;\/b&gt;/); assert.doesNotMatch(out, /<b>now/)
  assert.match(out, /data-route="inbox"/)
})

test('opening a request leads to Decisions, where the decision needs the approver reason; this screen decides nothing', () => {
  const store = host()
  const sent = send(store, 'Cookout', 'Join us.')
  const ledger = store.getState().ledger.length
  store.navigate('inbox')
  assert.equal(store.getState().route, 'inbox')
  assert.match(page(store), /Announce: Cookout/)
  assert.equal(store.decide(sent.proposalId, 'approve', '').ok, false)
  assert.equal(store.getState().proposals.find((p) => p.id === sent.proposalId).status, 'pending')
  assert.equal(store.decide(sent.proposalId, 'approve', 'Clear and in policy').ok, true)
  store.navigate('announcements')
  const out = page(store)
  assert.match(out, /Approved to publish/); assert.match(out, /Approved by/)
  assert.doesNotMatch(out, /data-action="(approve|decide)/)
  assert.ok(store.getState().ledger.length > ledger); assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('the assistant answers from the requests, suggests a reason, and never decides', () => {
  const store = host()
  const flagged = send(store, 'Hall notice', 'This hallway is unsafe')
  send(store, 'Cookout', 'Join us.', 'all-students')
  const before = JSON.stringify(store.getState().proposals)
  assert.equal(store.askAnnouncements('waiting').ok, true)
  let out = page(store)
  assert.match(out, /2 announcements are waiting; 1 was flagged by screening\./)
  assert.match(out, /Suggested reason if you decline “Hall notice”: the screening flagged 1 term/)
  assert.equal(JSON.stringify(store.getState().proposals), before)
  store.decide(flagged.proposalId, 'reject', 'Reword the hallway claim')
  store.askAnnouncements('told'); out = page(store)
  assert.match(out, /No announcement was approved in the last seven days/)
  assert.match(out, /Reason: Reword the hallway claim/)
  const open = store.getState().announcements.find((a) => a.title === 'Cookout')
  store.decide(open.proposalId, 'approve', 'Fine'); store.askAnnouncements('told'); out = page(store)
  assert.match(out, /1 announcement\./); assert.match(out, /“Cookout” to All students announcement, reaching 400/)
  assert.equal(approvedThisWeek(announcementRequests(store.getState()), '2026-11-30T00:00:00Z').length, 0)
  assert.equal(store.askAnnouncements('x').code, 'UNKNOWN_QUESTION')
  store.setRole('events-moderator'); assert.equal(store.askAnnouncements('waiting').code, 'POLICY_DENIED')
})

test('the screen reads in Spanish with a message for every English one', () => {
  const store = host({ language: 'es-US', locale: 'es-ES' })
  send(store, 'Aviso', 'Este pasillo es unsafe'); store.askAnnouncements('waiting')
  const out = page(store)
  assert.match(out, /esperan aquí su decisión/); assert.match(out, /1 en espera/); assert.match(out, /Abrir en Decisiones/)
  assert.match(out, /1 anuncio está en espera; 1 fue marcado/)
  assert.doesNotMatch(out, /sa\.[a-z]/)
  assert.deepEqual(Object.keys(ANNOUNCEMENT_MESSAGES['es-US']).sort(), Object.keys(ANNOUNCEMENT_MESSAGES['en-US']).sort())
})
