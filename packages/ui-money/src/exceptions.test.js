import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { accountsModule, aidDirectorModule, aidReviewerModule } from './index.js'
import { EXCEPTION_MESSAGES } from './exception-copy.js'

const clock = () => new Date('2026-12-15T12:00:00Z')
const modules = [aidReviewerModule, aidDirectorModule, accountsModule]
const page = (store) => renderAppHtml(store.getState(), store.meta)
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ')
const demo = () => { const store = createHost({ modules, clock }); assert.equal(store.setRole('aid-reviewer').ok, true); store.navigate('aid-exceptions'); return store }

test('one name, Exceptions, says what an exception is and that a flag never decides', () => {
  const store = demo()
  const out = page(store)
  assert.match(out, /<h1 id="exc-h">Exceptions<\/h1>/)
  assert.ok(store.meta.routes['aid-reviewer'].some((route) => route.id === 'aid-exceptions' && route.label === 'Exceptions'))
  assert.match(text(out), /An exception is a request to appeal an eligibility rule/)
  assert.match(text(out), /A flag never decides the case: only you decide it, and a decision needs your reason\./)
  assert.doesNotMatch(text(out), /Authoritative standing|Review eligibility exceptions|Aid exception review/)
  assert.match(text(out), /official academic standing/)
})

test('the empty state says what arrives and the example case lays rule, standing and evidence side by side, labelled an example', () => {
  const out = page(demo()), read = text(out)
  assert.match(read, /No cases are waiting/)
  assert.match(read, /An appeal of an aid award/)
  assert.match(read, /A request for an eligibility exception/)
  assert.match(read, /Example of a case \(not a real one\)/)
  assert.match(read, /Published rule .*Official academic standing .*Supporting evidence .*Earlier decisions on similar cases/)
  assert.match(read, /Suggestion from the assistant \(not a decision\)/)
  assert.doesNotMatch(out.split('data-aid-exceptions')[1].split('</section>\n</main>')[0] ?? '', /data-form="money-decision"|data-form="decide"/, 'the example cannot be decided')
})

test('the screen is whole messages in Spanish too, with the same keys', () => {
  const store = demo()
  store.setPreferences({ language: 'es-US', locale: 'es-US' })
  const out = page(store)
  assert.match(out, /<h1 id="exc-h">Excepciones<\/h1>/)
  assert.match(text(out), /Situación académica oficial/)
  assert.match(text(out), /Una señal nunca decide el caso/)
  assert.deepEqual(Object.keys(EXCEPTION_MESSAGES['es-US']).sort(), Object.keys(EXCEPTION_MESSAGES['en-US']).sort())
})

test('the assistant explains how a case is reviewed and labels its output a suggestion; it records nothing', () => {
  const store = demo()
  const ledger = store.getState().ledger.length
  store.ask('How do I review an exception appeal?')
  const answer = store.getState().answer
  assert.equal(answer.title, 'How an exception is reviewed')
  assert.match(answer.lines.join(' '), /Automated flags only point at a case\. Any summary or recommendation I give is a suggestion; you decide\./)
  assert.equal(store.getState().ledger.length, ledger)
})

// ---- connected ----
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (inbox, writes = []) => createHost({ modules, platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
  const u = new URL(url)
  if (u.pathname === '/v1/platform/auth/session') return response({ actor: { id: 'money-person', roles: ['financial_aid_reviewer'] } })
  if (options.method === 'POST') { writes.push(u.pathname); return response({ proposal: {} }) }
  if (u.pathname === '/v1/platform/inbox') return response(inbox)
  return response({ proposals: [] })
} } })
const wait = () => new Promise((resolve) => setTimeout(resolve, 0))
const waitingCase = { id: 'case-1', revision: 'r1', status: 'awaiting_approval', agentId: 'aid-flagger', workUnitIds: ['highered.aid-eligibility.exception-review'], effects: [{ notice: 'Records the reviewer’s decision on the exception.' }], subjectId: 'person-123456', createdAt: new Date(Date.now() - 5.5 * 86_400_000).toISOString(), expiresAt: '2026-12-22T12:00:00Z' }

test('connected: each case shows type, a minimized student reference, age, due date and effect from the server, and says what is not stated', async () => {
  const store = rig({ queue: [waitingCase, { ...waitingCase, id: 'other', workUnitIds: ['highered.finances.payment-plan'] }], recent: [] })
  await store.ready; store.navigate('aid-exceptions'); await wait()
  const out = page(store), read = text(out)
  assert.match(out, /data-aid-exceptions="server"/)
  assert.match(read, /1 case is waiting/)
  assert.match(out, /data-fact="type">Eligibility exception review/)
  assert.match(out, /data-fact="student">ending 3456/)
  assert.doesNotMatch(out, /person-123456/, 'the full reference is not shown')
  assert.match(out, /data-fact="age">5 days/)
  assert.match(read, /Decision due Dec 22, 2026/)
  assert.match(read, /Records the reviewer’s decision on the exception\./)
  assert.match(out, /data-fact="rule">Not stated by the platform/)
  assert.match(read, /Suggestion from the assistant \(not a decision\)/)
  assert.doesNotMatch(out, /data-exception-case="other"/, "a case for another office is not listed")
  assert.match(out, /data-form="money-decision"/)
})

test('connected: a decision needs the reviewer’s reason and nothing is sent without one', async () => {
  const writes = []
  const store = rig({ queue: [waitingCase], recent: [] }, writes)
  await store.ready; store.navigate('aid-exceptions'); await wait()
  const form = (values, dataset) => ({ dataset, elements: { namedItem: (name) => ({ value: values[name] || '' }) } })
  const decide = (reason, action) => store.meta.bindings.submit['money-decision'](store, form({ rationale: reason }, { id: 'case-1', revision: 'r1' }), { submitter: { value: action } })
  assert.equal((await decide('', 'approve')).code, 'RATIONALE_REQUIRED')
  assert.equal((await decide('ok', 'reject')).code, 'RATIONALE_REQUIRED')
  assert.equal(writes.length, 0)
  assert.equal((await decide('Meets the published appeal reason', 'approve')).status, 200)
  assert.equal(writes.length, 1)
})

test('connected: an empty queue says what arrives; decided cases are listed', async () => {
  const store = rig({ queue: [], recent: [{ ...waitingCase, status: 'rejected' }] })
  await store.ready; store.navigate('aid-exceptions'); await wait()
  const read = text(page(store))
  assert.match(read, /No cases are waiting\. These kinds of case can arrive here/)
  assert.match(read, /Recently decided .*case-1.*rejected/)
})
