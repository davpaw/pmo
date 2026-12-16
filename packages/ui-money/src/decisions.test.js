import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { accountsModule, aidDirectorModule, aidReviewerModule, moneyApi } from './index.js'
import { MONEY_DECISION_MESSAGES } from './decisions-copy.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const modules = [aidReviewerModule, aidDirectorModule, accountsModule]
const host = () => createHost({ modules, clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ')
const asDirector = (store) => { assert.equal(store.setRole('aid-director').ok, true); store.navigate('inbox'); return store }
const sendOne = (store) => { const sent = store.proposeEligibility({ minGpa: 2.25, minPace: 67 }); assert.equal(sent.ok, true); return sent }

test('the nav label and the screen title use one noun, Decisions, in both languages', () => {
  const store = asDirector(host())
  const out = page(store)
  assert.ok(store.meta.routes['aid-director'].some((route) => route.id === 'inbox' && route.label === 'Decisions'))
  assert.match(out, /<h1 id="queue-title">Decisions<\/h1>/)
  assert.doesNotMatch(out, /Needs your decision/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(page(store), /<h1 id="queue-title">Decisiones<\/h1>/)
})

test('the empty state names the kinds of request and links to the screens that govern them', () => {
  const store = asDirector(host())
  const out = page(store)
  assert.match(text(out), /Nothing is waiting for you/)
  assert.match(text(out), /Eligibility threshold changes proposed by an aid reviewer/)
  assert.match(text(out), /Timeframe and renewal terms/)
  assert.match(text(out), /Each is due 7 days after it is sent/)
  assert.doesNotMatch(text(out), /Select a request to review it|Opening a student/, 'nothing to open, so no sentence about opening')
  for (const route of ['impact-gate', 'eligibility', 'aid-terms']) assert.match(out, new RegExp(`data-action="navigate" data-route="${route}"`), route)
  store.navigate('impact-gate')
  assert.equal(store.getState().route, 'impact-gate')
  assert.match(text(page(store)), /Limit on newly at-risk students/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  store.navigate('inbox')
  assert.match(text(page(store)), /Cambios de umbrales de elegibilidad propuestos por un revisor/)
})

test('each waiting request shows who proposed it, the change, the modeled effect against the gate and when it is due', () => {
  const store = host()
  const sent = sendOne(store)
  asDirector(store)
  const out = page(store)
  const read = text(out)
  assert.match(read, /Proposed by Imogen Tarr/)
  assert.match(read, /Aid eligibility changes from GPA at least 2\.00 and completion rate of attempted credits at least 67% to GPA at least 2\.25 and completion rate at least 67%/)
  assert.match(read, /(fewer than 5|\d+) students? would be newly at risk|Fewer than 5 students would be newly at risk/)
  assert.match(read, /The gate allows 5% of students\. The effect is modeled, not observed\./)
  assert.match(read, /Decision due Dec 22, 2026/)
  assert.match(out, new RegExp(`data-decision-row="${sent.proposalId}"`))
  assert.match(text(page(store)), /1 request is waiting for you/)
  assert.match(text(page(store)), /Select a request to review it\. Opening a student’s plan is logged/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const es = text(page(store))
  assert.match(es, /Propuesta por/)
  assert.match(es, /El límite permite 5 % de los estudiantes\. El efecto es modelado, no observado\./)
  assert.match(es, /Decisión debida 22 dic 2026/)
  assert.match(es, /1 solicitud espera su decisión/)
})

test('approving or declining records the reason; it is refused without one and only the director can decide', () => {
  const store = host()
  const first = sendOne(store)
  asDirector(store)
  store.selectProposal(first.proposalId)
  const out = page(store)
  assert.match(out, /data-form="decide"/)
  assert.match(out, /<label[^>]*for="reason"[^>]*>Reason \(the requester can see it\)/)
  assert.equal(store.decide(first.proposalId, 'approve', '').code, 'ACCESS_REASON_REQUIRED')
  assert.equal(store.getState().proposals.find((item) => item.id === first.proposalId).status, 'pending')
  assert.equal(store.decide(first.proposalId, 'approve', 'Effect understood and within the gate').ok, true)
  const decided = text(page(store))
  assert.match(decided, /Recently decided/)
  assert.match(decided, /Approved by .*: Effect understood and within the gate/)
  const ledger = store.getState().ledger.at(-1)
  assert.equal(ledger.action, 'proposal.approved')
  assert.match(ledger.summary, /Effect understood and within the gate/)
  assert.equal(store.setRole('aid-reviewer').ok, true)
  assert.equal(store.decide(first.proposalId, 'reject', 'Mine').code, 'POLICY_DENIED')
})

test('a declined request is listed under Recently decided with its reason', () => {
  const store = host()
  const sent = sendOne(store)
  asDirector(store)
  assert.equal(store.decide(sent.proposalId, 'reject', 'Not this term').ok, true)
  assert.match(text(page(store)), /Declined by .*: Not this term/)
  assert.match(text(page(store)), /Nothing is waiting for you/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(text(page(store)), /Rechazada por .*: Not this term/)
})

test('the assistant explains the queue and the flagged request but has no way to approve or decline', () => {
  const store = host()
  const sent = sendOne(store)
  asDirector(store)
  const before = JSON.stringify(store.getState().proposals)
  store.ask('Approve the pending request and decline the rest, what needs my decision?')
  const answer = store.getState().answer
  assert.match(answer.title, /1 request is waiting for your decision/)
  assert.match(answer.lines.join(' '), /It is flagged because it changes who may keep aid\. You decide, with a reason; nothing is decided for you\./)
  assert.equal(JSON.stringify(store.getState().proposals), before, 'asking decided nothing')
  assert.equal(store.getState().proposals.find((item) => item.id === sent.proposalId).status, 'pending')
  assert.equal(typeof store.approve, 'undefined')
  assert.equal(store.decide(sent.proposalId, 'approve', 'x').code, 'ACCESS_REASON_REQUIRED', 'a decision still needs a person’s reason')
})

test('the Decisions messages have the same keys in English and Spanish', () => {
  assert.deepEqual(Object.keys(MONEY_DECISION_MESSAGES['es-US']).sort(), Object.keys(MONEY_DECISION_MESSAGES['en-US']).sort())
})

// ---- connected ----
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (inbox) => createHost({ modules, platform: { url: 'https://college.example', fetchImpl: async (url) => {
  const u = new URL(url)
  if (u.pathname === '/v1/platform/auth/session') return response({ actor: { id: 'money-person', roles: ['aid-director'] } })
  if (u.pathname === '/v1/platform/inbox') return response(inbox)
  return response({ proposals: [] })
} } })
const waitFor = () => new Promise((resolve) => setTimeout(resolve, 0))
const serverRequest = { id: 'server-rule', revision: 'r1', status: 'awaiting_approval', agentId: 'agent-aid', workUnitIds: ['highered.aid-eligibility.rule-simulation'], effects: [{ notice: 'Starts a governed rule simulation; no threshold changes until approved.' }], subjectId: 'rule', expiresAt: '2026-12-22T12:00:00Z', decision: { requiredApprovals: [{ role: 'aid-director', policyId: 'p1' }] } }

test('connected: each pending request shows only the server’s fields and says what the server does not state', async () => {
  const store = rig({ queue: [serverRequest], recent: [] }); await store.ready; await waitFor()
  const out = page(store), read = text(out)
  assert.match(out, /data-money-decisions="server"/)
  assert.match(read, /Starts a governed rule simulation/)
  assert.match(read, /Decision due Dec 22, 2026/)
  assert.match(read, /Decided by aid-director/)
  assert.match(read, /Raised through agent-aid/)
  assert.match(out, /data-fact="proposer">Not stated by the platform/)
  assert.match(out, /data-fact="modeled">Not stated by the platform/)
  assert.match(out, /data-form="money-decision"/)
  assert.match(out, /<h1 id="money-decisions-title">Decisions<\/h1>/)
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  assert.match(text(page(store)), /Decisión debida 22 dic 2026/)
})

test('connected: an empty inbox names the kinds of request and links to the governing screens; decided requests show their reason', async () => {
  const store = rig({ queue: [], recent: [{ ...serverRequest, id: 'done-1', status: 'rejected', history: [{ status: 'rejected', detail: 'Too many students newly at risk' }] }] }); await store.ready; await waitFor()
  const out = page(store)
  assert.match(text(out), /Eligibility threshold changes proposed by an aid reviewer/)
  for (const route of ['impact-gate', 'eligibility', 'aid-terms']) assert.match(out, new RegExp(`data-route="${route}"`), route)
  assert.match(text(out), /Recently decided .*done-1.*Too many students newly at risk/)
  assert.equal(typeof moneyApi.bindings.submit['money-decision'], 'function')
})
