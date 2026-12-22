import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { eventsModeratorModule, studentAffairsModule } from './index.js'
import { ANNOUNCEMENT_MESSAGES } from './announcements-copy.js'
import { proposeAudience } from './announcements-part.js'

// Step 8.14.20: screening beside the draft, status and decline reason after sending, an assistant draft that sends nothing, Spanish.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences, role = 'events-moderator') => { const store = createHost({ modules: [eventsModeratorModule, studentAffairsModule], clock, preferences }); store.setRole(role); store.navigate('announcements'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the screening result and a preview follow the draft, using only what the screening returns', () => {
  const store = open()
  assert.match(page(store), /Write a title and a message to see the screening result/)
  assert.equal(store.keepAnnouncementDraft({ title: 'Notice', body: 'This hallway is unsafe', audience: 'residents' }).ok, true)
  const out = page(store)
  assert.match(out, /Flagged for a closer look: unsafe/)
  assert.match(out, /Checked: the title and the message/)
  assert.match(out, /As students see it/)
  assert.match(out, /This audience reaches 183 of 400 students/)
  store.keepAnnouncementDraft({ title: 'Cookout', body: 'Join us at six.', audience: 'all-students' })
  assert.match(page(store), /Nothing flagged/)
})

test('the assistant proposes a draft from one sentence and sends nothing', () => {
  const store = open()
  const ledger = store.getState().ledger.length
  assert.equal(store.proposeAnnouncementDraft('   ').code, 'SENTENCE_REQUIRED')
  assert.equal(store.proposeAnnouncementDraft('Residents: the fall cookout is on the lawn on Friday at six. Bring a friend.').ok, true)
  const state = store.getState()
  assert.equal(state.annDraft.audience, 'residents')
  assert.equal(state.annDraft.title, 'Residents: the fall cookout is on the lawn on Friday at six')
  assert.equal(state.announcements.length, 0)
  assert.equal(state.proposals.some((proposal) => proposal.kind === 'campus-announcement'), false)
  assert.equal(state.ledger.length, ledger)
  const out = page(store)
  assert.match(out, /Proposed audience: Residents[^<]*reaches 183 of 400 students/)
  assert.match(out, /nothing is sent until you choose Send to student affairs/)
  assert.equal(proposeAudience('Parking lot B closes'), 'commuters')
  assert.equal(proposeAudience('Library hours change'), 'all-students')
  assert.equal(store.draftAnnouncement(state.annDraft).ok, true)
  assert.equal(store.getState().annDraft.title, '')
})

test('each sent announcement shows its status, and the approver reason when declined', () => {
  const store = open()
  const sent = store.draftAnnouncement({ title: 'Fall cookout', body: 'Join us.', audience: 'residents' })
  assert.match(page(store), /Awaiting a decision/)
  assert.match(page(store), /Waiting for student affairs to decide/)
  store.setRole('student-affairs')
  assert.equal(store.decide(sent.proposalId, 'reject', 'Name the date and place <b>first</b>').ok, true)
  store.setRole('events-moderator'); store.navigate('announcements')
  const out = page(store)
  assert.match(out, /Declined by/)
  assert.match(out, /Reason: Name the date and place &lt;b&gt;first&lt;\/b&gt;/)
  assert.doesNotMatch(out, /<b>first/)
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('only the events moderator sees the assistant and cannot propose as another role', () => {
  const store = open({}, 'student-affairs')
  assert.doesNotMatch(page(store), /data-form="announcement-assist"/)
  assert.equal(store.proposeAnnouncementDraft('x').code, 'POLICY_DENIED')
})

test('the screen reads in Spanish with locale numbers and every message present', () => {
  const store = open({ language: 'es-US', locale: 'es-ES' })
  store.proposeAnnouncementDraft('Estacionamiento cerrado el viernes')
  const out = page(store)
  assert.match(out, /Redactar con el asistente/)
  assert.match(out, /Público propuesto: Estudiantes que viajan/)
  assert.match(out, /Enviar a asuntos estudiantiles/)
  assert.doesNotMatch(out, /assist\.|draft\.|screen\.|timeline\./)
  assert.deepEqual(Object.keys(ANNOUNCEMENT_MESSAGES['es-US']).sort(), Object.keys(ANNOUNCEMENT_MESSAGES['en-US']).sort())
})
