import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { APPROVER_MESSAGES } from './approver-copy.js'
import { CAMPAIGN_MESSAGES } from './campaign-copy.js'
import { SAMPLE_PROPOSAL_ID } from './data.js'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.22.3: the enrollment manager's Decisions screen shows a sample request and records each decision with a reason.
const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const demo = (language = 'en-US') => { const store = createHost({ modules, clock, preferences: { language, locale: language } }); store.setRole('enrollment-manager'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const decisionsOf = (store) => store.getState().ledger

test('both languages have the same approver messages, and the campaign catalogue includes them', () => {
  assert.deepEqual(Object.keys(APPROVER_MESSAGES['es-US']).sort(), Object.keys(APPROVER_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const id of Object.keys(APPROVER_MESSAGES[language])) {
    assert.equal(CAMPAIGN_MESSAGES[language][id], APPROVER_MESSAGES[language][id], `${language} ${id}`)
    assert.ok(APPROVER_MESSAGES[language][id].trim(), id)
  }
})

test('the demo queue holds one sample campaign request built by the real rules', () => {
  const store = demo()
  const [sample] = store.getState().proposals.filter((item) => item.id === SAMPLE_PROPOSAL_ID)
  assert.equal(sample.approverRole, 'enrollment-manager')
  assert.equal(sample.campaign.audienceSize, 356)
  assert.equal(sample.campaign.limit, 200)
  store.setRole('recruiter'); store.setRole('enrollment-manager')
  assert.equal(store.getState().proposals.filter((item) => item.id === SAMPLE_PROPOSAL_ID).length, 1)
})

test('each row gives the campaign, requester, channel, audience against the limit and due time; the detail gives the message', () => {
  const store = demo()
  store.selectProposal(SAMPLE_PROPOSAL_ID)
  const out = page(store)
  assert.match(out, /Fall deadline reminder/)
  assert.match(out, /Jordan Lee|Sam Patel|data-campaign-facts/)
  assert.match(out, /Email/)
  assert.match(out, /356 of 200/)
  assert.match(out, /Due Oct 19, 2026/)
  assert.match(out, /Fall applications close March 1/)
  assert.match(out, /Applications for the fall term close on March 1/)
  assert.match(out, /14 duplicate records and 85 people who have not agreed to Email/)
  assert.match(out, /cannot approve it/)
  assert.match(out, /Approval and sending are separate/)
  assert.match(out, /data-campaign-summary/)
  assert.doesNotMatch(out, /\[object Object\]|undefined|NaN/)
})

test('one name is used for the queue and the footer is about campaigns, not a student plan', () => {
  const store = demo()
  assert.equal(store.meta.routes['enrollment-manager'].find((route) => route.id === 'inbox').label.messages['en-US'], 'Decisions')
  const out = page(store)
  assert.match(out, /<h1[^>]*>Decisions/)
  assert.doesNotMatch(out, /Needs your decision|student’s plan|student's plan/)
  assert.doesNotMatch(out, /Opening a campaign request is recorded in the audit trail/)
  assert.match(out, /Select a campaign to review it/)
  // The footer sentence is not fixed text any more (8.2.66): About this page asks the platform, and says so when it cannot answer.
  store.ask('About this page')
  assert.match(page(store), /The explanation is not available right now/)
})

test('Approve and Reject need a reason and each decision is in the audit trail with it', () => {
  const store = demo()
  store.selectProposal(SAMPLE_PROPOSAL_ID)
  const out = page(store)
  assert.match(out, /<textarea[^>]*name="reason"[^>]*required/)
  assert.match(out, /value="approve"/); assert.match(out, /value="reject"/)
  assert.equal(store.decide(SAMPLE_PROPOSAL_ID, 'approve', '  ').ok, false)
  assert.equal(store.getState().proposals.find((item) => item.id === SAMPLE_PROPOSAL_ID).status, 'pending')
  assert.equal(store.decide(SAMPLE_PROPOSAL_ID, 'reject', 'Wait for the March list').ok, true)
  const entry = decisionsOf(store).find((item) => item.action === 'proposal.declined')
  assert.match(entry.summary, /Wait for the March list/)
  const after = page(store)
  assert.match(after, /Decided/); assert.match(after, /Rejected/); assert.match(after, /rejected this request: Wait for the March list/)
  assert.match(after, /recorded in the audit trail/)
})

test('approving records the approval, and the campaign still does not send', () => {
  const store = demo()
  assert.equal(store.decide(SAMPLE_PROPOSAL_ID, 'approve', 'Audience is within the rules').ok, true)
  assert.ok(decisionsOf(store).some((item) => item.action === 'proposal.approved' && /within the rules/.test(item.summary)))
  assert.equal(store.getState().campaigns.length, 0)
})

test('a campaign a recruiter creates appears in the queue with its real audience and message', () => {
  const store = demo()
  store.setRole('recruiter')
  const result = store.createCampaign('student', { name: 'Open house', channel: 'email', subject: 'Open house', body: 'Come and see the campus on Saturday.' })
  assert.equal(result.ok, true)
  store.setRole('enrollment-manager')
  store.selectProposal(result.proposalId)
  const out = page(store)
  assert.match(out, /Open house/); assert.match(out, /Come and see the campus on Saturday/)
  assert.match(out, /There is no earlier campaign|The last campaign for this kind reached/)
})

test('Spanish shows the same screen in Spanish with no English labels', () => {
  const store = demo('es-US')
  store.selectProposal(SAMPLE_PROPOSAL_ID)
  const out = page(store)
  assert.match(out, /<h1[^>]*>Decisiones/); assert.match(out, /Aprobar solicitud/); assert.match(out, /Rechazar solicitud/)
  assert.match(out, /Correo electrónico/); assert.match(out, /356 de 200/); assert.match(out, /Vence 19 oct 2026/)
  store.ask('Acerca de esta página')
  assert.match(page(store), /La explicación no está disponible ahora/)
  // The navigation entry is the kernel's route label, which the kernel does not translate; the screen itself is.
  const screen = out.slice(out.indexOf('data-campaign-decisions'))
  assert.doesNotMatch(screen, /Approve request|Reject request|Select a campaign|Message preview/)
})
