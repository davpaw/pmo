import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, mobileCards, renderApp, renderAppHtml } from '@highered/ui-kernel'
import { policyModule } from './index.js'
import { POLICY_MOBILE_MESSAGES, draftsSummary, findingsSummary, labSummary, reviewSummary } from './policy-mobile.js'

// Step 8.20.15: four cards over existing screens, after the AI section. Counts use the same models as those screens.
const clock = () => new Date('2026-10-18T14:00:00Z')
const preferences = { language: 'en-US', locale: 'en-US', textSize: 1, dir: 'ltr' }
const host = () => createHost({ modules: [policyModule], clock, preferences })
const narrow = store => toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))
const page = store => {
  const state = store.getState()
  if (!state.resources && state.route !== 'policy-home' && !state.openPolicyViews?.[state.route]) store.togglePolicyDetails(state.route)
  return renderAppHtml(store.getState(), store.meta)
}
const summaries = store => Object.fromEntries(mobileCards(store.getState(), store.meta).cards.map(card => [card.id, card.summary]))
const response = (body, status = 200) => ({ status, json: async () => body })
const hex = (char, length) => char.repeat(length)
const finding = (n, extra = {}) => ({ schemaVersion: '2026-12-05.policy-finding.v1', id: hex(String(n), 32), draftId: `draft-${n}`, revision: 1, status: 'open', severity: 'warning', blocking: false, type: 'conflict', policyVersions: ['release@2'], scope: {}, evidence: {}, binding: hex('a', 64), observedAt: '2026-12-20T10:00:00.000Z', history: [], ...extra })
const draft = (id, status, author = 'signed-in-person', extra = {}) => ({ id, revision: 1, author: { id: author }, policy: { id: 'release', title: `Policy ${id}`, version: 1, metadata: {} }, status, reviews: [], requiredReviews: 1, assuranceStale: false, capabilities: { write: true, actions: [] }, ...extra })
const connected = ({ drafts = [], findings = [], overdue = 2, actor = 'signed-in-person' } = {}) => createHost({ modules: [policyModule], preferences, platform: { url: 'https://college.example', fetchImpl: async url => {
  const path = new URL(url).pathname
  if (path.endsWith('/auth/session')) return response({ actor: { id: actor, roles: ['policy-author'] } })
  if (path === '/v1/platform/policy-assurance') return response({ schemaVersion: '2026-12-06.policy-assurance.v1', at: '2026-12-06', counts: { policies: 3, openFindings: 99, overdueReviews: overdue }, queues: [], ownerQueue: [], coverage: { universe: 'unknown', denominator: 0, reports: [] }, reminders: [], monitor: {}, unassessed: [] })
  if (path === '/v1/platform/policy-findings') return response({ schemaVersion: '2026-12-05.policy-finding.v1', at: '2026-12-20T15:30:00.000Z', coverage: 'bounded-reports', rows: findings, truncated: false })
  if (path === '/v1/platform/policies/drafts') return response({ drafts, context: { canCreate: true, organizations: [], taxonomy: { categories: ['internal'] } } })
  return response({})
} } })

test('the policy role declares four cards over existing routes, each with the reads of its summary and one question', () => {
  const cards = policyModule.mobile.cards
  assert.deepEqual(cards.map(card => card.id), ['findings', 'drafts', 'review', 'lab'])
  assert.ok(cards.length <= 4)
  assert.deepEqual(cards.map(card => card.route), ['policy-findings', 'policy-drafts', 'policy-review', 'policy-simulation'])
  for (const card of cards) assert.ok(policyModule.routes.some(route => route.id === card.route), card.id)
  const reads = policyModule.platform.routes['policy-home']
  assert.ok(reads.every(read => read.quiet))
  for (const card of cards) for (const id of card.reads) assert.ok(reads.some(read => read.id === id), `${card.id} names ${id}`)
  assert.deepEqual(reads.map(read => read.path), ['/v1/platform/policy-assurance', '/v1/platform/policy-findings', '/v1/platform/policies/drafts'])
  assert.deepEqual(policyModule.grants, ['policy.author'])
  assert.equal(policyModule.role.landing, 'policy-home')
})

test('on a narrow screen the AI section comes before the cards, every card opens its screen and the Overview stays one route away', () => {
  const store = host()
  const out = narrow(store)
  assert.match(out, /ds-mobile/)
  assert.equal((out.match(/<h1[ >]/g) || []).length, 1)
  assert.ok(out.indexOf('data-form="ask"') > -1 && out.indexOf('data-form="ask"') < out.indexOf('mobile-card'), 'the assistant comes first')
  assert.equal((out.match(/class="mobile-card"/g) || []).length, 4)
  for (const route of ['policy-findings', 'policy-drafts', 'policy-review', 'policy-simulation']) assert.match(out, new RegExp(`data-action="navigate" data-route="${route}"`))
  assert.doesNotMatch(out, /data-form="propose-draft"/)
  for (const route of ['policy-drafts', 'policy-review', 'policy-simulation', 'policy-findings']) { assert.equal(store.navigate(route).ok, true); assert.equal(store.getState().route, route) }
  assert.equal(store.navigate('studio').ok, true)
  store.togglePolicyDetails('studio')
  assert.match(narrow(store), /data-form="propose-draft"/)
})

test('standalone summaries are marked as demonstration data and match what the screens list', () => {
  const store = host()
  assert.deepEqual(summaries(store), { findings: 'Demonstration data: 4 open findings', drafts: 'Demonstration data: You have no drafts', review: 'Demonstration data: Nothing is waiting for review', lab: 'Demonstration data: No drafts to replay on past cases' })
  store.navigate('studio')
  const a = store.createDraft('pol-overload', 20).id; store.simulateDraft(a); store.submitDraft(a)
  store.createDraft('pol-waitlist', 12)
  const proposed = store.proposeDraft('raise the transfer credit limit to 18'); void proposed
  const listed = route => { store.navigate(route); return page(store) }
  const count = (html, attr) => (html.match(new RegExp(`<article[^>]* ${attr}="`, 'g')) || []).length
  const mine = count(listed('policy-drafts'), 'data-draft'), lab = count(listed('policy-simulation'), 'data-lab'), review = count(listed('policy-review'), 'data-review')
  const now = summaries(store)
  assert.equal(now.drafts, `Demonstration data: ${mine === 1 ? '1 draft of yours' : `${mine} drafts of yours`}`)
  assert.match(now.review, /^Demonstration data: 1 draft waiting for review$/)
  assert.equal(review, 1)
  assert.equal(now.lab, `Demonstration data: ${lab === 1 ? '1 draft' : `${lab} drafts`} to replay on past cases`)
  assert.ok(mine >= 2)
  const before = store.getState().findingDecisions?.length || 0
  const id = 'conflict-pol-overload-pol-transfer'
  const open = Number(summaries(store).findings.match(/(\d+) open/)[1])
  store.decideFinding(id, 'confirm', 'The limits should match.')
  assert.equal(Number(summaries(store).findings.match(/(\d+) open/)[1]), open - 1, 'a decided finding leaves the open list')
  assert.equal(store.getState().findingDecisions.length, before + 1)
  store.navigate('policy-findings')
  assert.match(page(store), new RegExp(`${open - 1}\\b`))
})

test('connected summaries use the same lists as the screens, drop the demonstration mark and never invent an overdue figure', async () => {
  const store = connected({ drafts: [draft('d1', 'draft'), draft('d2', 'in_review'), draft('d3', 'in_review', 'someone-else'), draft('d4', 'proposed', 'policy-assistant', { assistant: { requestedBy: 'signed-in-person' } })], findings: [finding(1), finding(2, { status: 'dismissed' }), finding(3, { decision: { outcome: 'confirmed', reason: 'ok ok ok ok', byId: 'a', at: '2026-12-21T10:00:00.000Z' } }), finding(4, { status: 'stale' })], overdue: 2 })
  await store.ready
  assert.deepEqual(summaries(store), { findings: '2 open findings · 2 overdue policy reviews', drafts: '3 drafts of yours', review: '2 drafts waiting for review', lab: '4 drafts to replay on past cases' })
  store.navigate('policy-findings'); await store.load()
  assert.match(page(store), /Open \(2\)|2/)
  const one = connected({ findings: [finding(1)], overdue: 1 }); await one.ready
  assert.equal(summaries(one).findings, '1 open finding · 1 overdue policy review')
  assert.equal(summaries(one).drafts, 'You have no drafts')
})

test('absent, stale, malformed or unavailable connected evidence is never shown as demonstration data or a guessed zero', async () => {
  const unavailable = 'Current information is unavailable. Refresh before relying on these figures.'
  const store = connected({ findings: [finding(1)], drafts: [draft('d1', 'draft')] }); await store.ready
  for (const mutate of [state => { state.resources['policy-home-drafts'].stale = true }, state => { state.resources['policy-home-drafts'].status = 'failed' }, state => { delete state.resources['policy-home-drafts'] }, state => { state.resources['policy-home-drafts'].data = { drafts: 'x' } }, state => { state.connection = { online: false } }, state => { state.connection = { online: true, needsRefresh: true } }]) {
    const state = structuredClone(store.getState()); mutate(state)
    assert.equal(draftsSummary(state), unavailable); assert.equal(reviewSummary(state), unavailable); assert.equal(labSummary(state), unavailable)
  }
  const bad = structuredClone(store.getState()); bad.resources['policy-home-findings'].data.rows[0].binding = 'x'
  assert.equal(findingsSummary(bad), unavailable)
  const noAssurance = structuredClone(store.getState()); noAssurance.resources['policy-home-inventory'].data = { counts: {} }
  assert.equal(findingsSummary(noAssurance), '1 open finding', 'no overdue figure is guessed')
  for (const status of ['denied', 'session-expired', 'step-up-required']) {
    const state = structuredClone(store.getState()); state.resources['policy-home-drafts'].status = status
    const result = mobileCards(state, store.meta)
    assert.deepEqual(result.cards.map(card => card.id), ['findings'])
    assert.deepEqual(result.withheld.map(card => card.id), ['drafts', 'review', 'lab'])
  }
})

test('card text is whole in both languages with key and placeholder parity, and follows the saved language and locale', async () => {
  const en = POLICY_MOBILE_MESSAGES['en-US'], es = POLICY_MOBILE_MESSAGES['es-US']
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort())
  const variables = text => [...text.matchAll(/\{(\w+)(?:,|\})/g)].map(match => match[1]).sort()
  for (const key of Object.keys(en)) { assert.deepEqual(variables(en[key]), variables(es[key]), key); assert.notEqual(en[key], es[key], key) }
  const store = connected({ findings: [finding(1)], drafts: [draft('d1', 'in_review')], overdue: 1 }); await store.ready
  store.setPreferences({ language: 'es-US', locale: 'es-US', dir: 'rtl', textSize: 2 })
  assert.deepEqual(summaries(store), { findings: '1 hallazgo abierto · 1 revisión de política vencida', drafts: '1 borrador suyo', review: '1 borrador pendiente de revisión', lab: '1 borrador para repetir con casos pasados' })
  assert.deepEqual(mobileCards(store.getState(), store.meta).cards.map(card => card.title), ['Hallazgos', 'Mis borradores', 'Revisiones', 'Simulaciones'])
  const out = toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))
  assert.match(out, /Mis borradores/)
})

test('card questions point at the screen that answers them in both languages and give the assistant no authority', () => {
  const store = host()
  const cases = [['en-US', ['Show open findings and overdue reviews', 'policy-findings'], ['Show my drafts', 'policy-drafts'], ['Show the review queue', 'policy-review'], ['Open the simulation lab', 'policy-simulation']], ['es-US', ['Mostrar hallazgos abiertos y revisiones vencidas', 'policy-findings'], ['Mostrar mis borradores', 'policy-drafts'], ['Mostrar la cola de revisión', 'policy-review'], ['Abrir el laboratorio de simulación', 'policy-simulation']]]
  for (const [language, ...questions] of cases) {
    store.setPreferences({ language, locale: language })
    assert.deepEqual(mobileCards(store.getState(), store.meta).cards.map(card => card.questions[0]), questions.map(([question]) => question))
    for (const [question, route] of questions) {
      const ledger = store.getState().ledger.length, drafts = store.getState().drafts.length
      assert.equal(store.ask(question).ok, true)
      assert.equal(store.getState().answer.action.route, route, question)
      assert.equal(store.getState().ledger.length, ledger)
      assert.equal(store.getState().drafts.length, drafts)
    }
  }
  const fresh = host(); fresh.setPreferences({ language: 'es-US', locale: 'es-US' }); fresh.ask('Mostrar mis borradores')
  assert.equal(fresh.getState().answer.title, 'Abrir Mis borradores')
  assert.equal(fresh.getState().answer.lines[0], 'Esta pregunta se responde en la pantalla Mis borradores.')
  const other = host(); other.ask('Show policy drafts')
  assert.equal(other.getState().answer.action.route, 'studio', 'the existing intent is unchanged')
})

// 8.20.19: a discarded draft is not an active draft, so the card and the My drafts screen agree.
test('the My drafts card and the lab card leave out discarded drafts, standalone and connected', async () => {
  const store = host()
  store.navigate('studio')
  const a = store.createDraft('pol-overload', 20).id
  store.createDraft('pol-waitlist', 12)
  assert.equal(summaries(store).drafts, 'Demonstration data: 2 drafts of yours')
  store.discardDraft(a)
  const count = (html, attr) => (html.match(new RegExp(`<article[^>]* ${attr}="`, 'g')) || []).length
  store.navigate('policy-drafts')
  assert.equal(count(page(store), 'data-draft'), 1, 'the screen lists one active draft')
  assert.equal(summaries(store).drafts, 'Demonstration data: 1 draft of yours')
  assert.equal(summaries(store).lab, 'Demonstration data: 1 draft to replay on past cases')
  const live = connected({ drafts: [draft('d1', 'draft'), draft('d2', 'discarded'), draft('d3', 'in_review')] })
  await live.ready
  assert.equal(summaries(live).drafts, '2 drafts of yours')
  assert.equal(summaries(live).lab, '2 drafts to replay on past cases')
  live.navigate('policy-drafts'); await live.load()
  assert.equal(count(page(live), 'data-draft'), 2, 'the screen lists the same two')
})
