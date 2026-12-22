import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, mobileCards } from '@highered/ui-kernel'
import { housingCoordinatorModule, housingData, roommateSummary } from './index.js'
import { campusResources } from './api.js'
import { HOUSING_MOBILE_MESSAGES, housingAvailabilitySummary, roommateMatchesSummary, housingReviewSummary } from './housing-mobile.js'

const visitor = 'highered.housing.visitor-registration', repair = 'highered.housing.maintenance-request'
const proposal = (status, workUnitIds, id = 'SECRET-request') => ({ id, revision: 'r1', status, workUnitIds, intent: { goal: 'SECRET-person' } })
const connectedHost = ({ housing = { open: 24, generalOpen: 20, openAccessible: 999, byBuilding: [{ name: 'SECRET-building' }] }, roommates = { found: true, pairCount: 9, unmatched: 3, pairs: [['SECRET-student-a', 'SECRET-student-b']] }, inbox = { queue: [proposal('awaiting_approval', [visitor])], recent: [] }, actor = () => 'fixture-office' } = {}) => createHost({ modules: [housingCoordinatorModule], platform: { url: 'https://college.example', fetchImpl: async url => {
  const path = new URL(url).pathname
  const body = path.endsWith('/auth/session') ? { actor: { id: actor(), roles: ['housing-coordinator'] } } : path.endsWith('/inbox') ? inbox : { data: path.endsWith('/roommate-matches') ? roommates : housing }
  return { status: 200, json: async () => structuredClone(body) }
} } })
const summaries = (state, meta) => Object.fromEntries(mobileCards(state, meta).cards.map(card => [card.id, card.summary]))
const unavailable = 'Current information is unavailable. Refresh before relying on these figures.'

test('three declared cards use only existing quiet Home reads, routes and safe count fields', async () => {
  const store = connectedHost(); await store.ready
  const { cards } = mobileCards(store.getState(), store.meta)
  assert.deepEqual(cards.map(card => card.id), ['availability', 'roommates', 'reviews'])
  assert.deepEqual(cards.map(card => card.route), ['housing', 'housing', 'housing'])
  assert.deepEqual(cards.map(card => card.summary), ['24 open beds · 20 in general availability', '9 proposed pairs · 3 unmatched', '1 request awaiting this office'])
  assert.doesNotMatch(JSON.stringify(cards), /SECRET|999|accessible|Demonstration data/)
  assert.deepEqual(housingCoordinatorModule.mobile.cards.flatMap(card => card.reads), ['campus-housing', 'campus-roommates', 'campus-inbox'])
  assert.deepEqual(campusResources['housing-coordinator']['housing-home'].map(read => read.id), housingCoordinatorModule.mobile.cards.flatMap(card => card.reads))
  assert.ok(campusResources['housing-coordinator']['housing-home'].every(read => read.quiet))
  assert.ok(cards.every(card => card.context.module === 'housing-coordinator' && card.context.role === 'housing-coordinator' && card.context.route === 'housing'))
})

test('assigned reviews count awaiting office requests once, excluding recent and unrelated entries', async () => {
  const store = connectedHost({ inbox: { queue: [proposal('awaiting_approval', [visitor]), { status: 'awaiting_approval', steps: [{ workUnitId: repair }] }, proposal('awaiting_approval', [visitor, repair]), proposal('approved', [visitor]), proposal('awaiting_approval', ['highered.dining.plan-change'])], recent: [proposal('awaiting_approval', [repair])] } }); await store.ready
  assert.equal(housingReviewSummary(store.getState()), '3 requests awaiting this office')
})

test('successful empty evidence is genuine zero, while malformed or absent fields are unavailable', async () => {
  const store = connectedHost({ housing: { open: 0, generalOpen: 0 }, roommates: { found: true, pairCount: 0, unmatched: 0, pairs: [] }, inbox: { queue: [], recent: [] } }); await store.ready
  assert.deepEqual(Object.values(summaries(store.getState(), store.meta)), ['0 open beds · 0 in general availability', '0 proposed pairs · 0 unmatched', 'No assigned requests are waiting'])
  const state = structuredClone(store.getState())
  for (const bad of [undefined, null, { open: 24 }, { open: '24', generalOpen: 20 }, { open: -1, generalOpen: 0 }, { open: Infinity, generalOpen: 0 }, { found: false, open: 0, generalOpen: 0 }]) {
    state.resources['campus-housing'].data = { data: bad }
    assert.equal(housingAvailabilitySummary(state), unavailable)
  }
  for (const bad of [{ pairs: [['SECRET']], unmatched: 1 }, { pairCount: 1, unmatched: undefined }, { pairCount: 1.5, unmatched: 0 }, { found: false, pairCount: 0, unmatched: 0 }]) {
    state.resources['campus-roommates'].data = { data: bad }
    assert.equal(roommateMatchesSummary(state), unavailable)
  }
  for (const bad of [{}, { queue: null }, { queue: [null] }, { queue: [{ status: 'awaiting_approval' }] }, { queue: [{ workUnitIds: [visitor] }] }, { queue: [{ status: 'awaiting_approval', workUnitIds: 'SECRET' }] }, { queue: [proposal('unknown-status', [visitor])] }, { queue: [proposal('pending', [visitor])] }]) {
    state.resources['campus-inbox'].data = bad
    assert.equal(housingReviewSummary(state), unavailable)
  }
})

test('loading, failed, partial, stale and missing connected evidence never becomes demo data or guessed zero', async () => {
  const store = connectedHost(); await store.ready
  const ids = ['campus-housing', 'campus-roommates', 'campus-inbox'], cards = ['availability', 'roommates', 'reviews']
  for (const [i, id] of ids.entries()) for (const status of ['loading', 'failed', 'partial', 'no-result', 'not-loaded']) {
    const state = structuredClone(store.getState()); state.resources[id].status = status
    assert.equal(summaries(state, store.meta)[cards[i]], unavailable, `${id}/${status}`)
  }
  for (const [i, id] of ids.entries()) {
    const stale = structuredClone(store.getState()); stale.resources[id].stale = true
    assert.equal(summaries(stale, store.meta)[cards[i]], unavailable)
    const missing = structuredClone(store.getState()); delete missing.resources[id]
    assert.equal(summaries(missing, store.meta)[cards[i]], unavailable)
  }
  for (const resources of [{}, undefined, null]) {
    const state = { ...store.getState(), remote: true, resources }
    assert.ok(Object.values(summaries(state, store.meta)).every(line => line === unavailable))
  }
})

test('kernel read gates withhold the corresponding card and keep other authorized cards', async () => {
  const store = connectedHost(); await store.ready
  for (const [i, id] of ['campus-housing', 'campus-roommates', 'campus-inbox'].entries()) for (const status of ['denied', 'session-expired', 'step-up-required']) {
    const state = structuredClone(store.getState()); state.resources[id].status = status
    const result = mobileCards(state, store.meta)
    assert.equal(result.cards.length, 2)
    assert.equal(result.withheld.length, 1)
    assert.equal(result.withheld[0].id, ['availability', 'roommates', 'reviews'][i])
  }
})

test('offline, refresh and reconciliation boundaries suppress counts until fresh evidence', async () => {
  const store = connectedHost(); await store.ready
  for (const connection of [{ online: false }, { online: true, needsRefresh: true }, { online: true, uncertain: true }]) {
    const state = { ...store.getState(), connection }
    assert.ok(Object.values(summaries(state, store.meta)).every(line => line === unavailable))
  }
  assert.equal(housingAvailabilitySummary({ ...store.getState(), role: 'dining-manager' }), unavailable)
  assert.equal(roommateMatchesSummary({ ...store.getState(), actor: null }), unavailable)
})

test('identity refresh clears earlier counts before loading the new authorized evidence', async () => {
  let actor = 'fixture-office-a'
  const housing = { open: 24, generalOpen: 20 }
  const store = connectedHost({ actor: () => actor, housing }); await store.ready
  assert.match(housingAvailabilitySummary(store.getState()), /^24 open beds/)
  actor = 'fixture-office-b'; housing.open = 8; housing.generalOpen = 7
  assert.match(housingAvailabilitySummary(store.getState()), /^24 open beds/)
  const refresh = store.refresh()
  assert.equal(housingAvailabilitySummary(store.getState()), unavailable)
  assert.deepEqual(Object.keys(store.getState().resources), [])
  await refresh
  assert.equal(store.getState().actor.id, actor)
  assert.equal(housingAvailabilitySummary(store.getState()), '8 open beds · 7 in general availability')
})

test('messages have key/placeholder parity, proper singulars and shared saved locale formatting', async () => {
  const en = HOUSING_MOBILE_MESSAGES['en-US'], es = HOUSING_MOBILE_MESSAGES['es-US']
  assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort())
  const variables = text => [...text.matchAll(/\{(\w+)(?:,|\})/g)].map(match => match[1]).sort()
  for (const key of Object.keys(en)) assert.deepEqual(variables(en[key]), variables(es[key]), key)
  const store = connectedHost({ housing: { open: 1, generalOpen: 1 }, roommates: { pairCount: 1, unmatched: 10000 } }); await store.ready
  assert.match(roommateMatchesSummary(store.getState()), /^1 proposed pair · 10,000 unmatched$/)
  store.setPreferences({ language: 'es-US', locale: 'de-DE', dir: 'rtl', textSize: 2 })
  assert.equal(housingAvailabilitySummary(store.getState()), '1 cama libre · 1 de disponibilidad general')
  assert.equal(roommateMatchesSummary(store.getState()), '1 pareja propuesta · 10.000 sin pareja')
  assert.equal(housingReviewSummary(store.getState()), '1 solicitud pendiente de esta oficina')
})

test('demo summaries reuse existing models, label their provenance, and questions never change rules', () => {
  const store = createHost({ modules: [housingCoordinatorModule] })
  const before = structuredClone(store.getState()), open = housingData().availability(before.housingRule), matches = roommateSummary(before.roommateRule)
  const initial = summaries(before, store.meta)
  assert.match(initial.availability, new RegExp(`^Demonstration data: ${open.open} open beds`))
  assert.match(initial.roommates, new RegExp(`^Demonstration data: ${matches.pairs} proposed pairs`))
  const withoutQueue = { ...before }; delete withoutQueue.proposals
  assert.equal(housingReviewSummary(withoutQueue), `Demonstration data: ${unavailable}`)
  assert.equal(housingReviewSummary({ ...before, proposals: [] }), 'Demonstration data: No assigned requests are waiting')
  assert.equal(housingReviewSummary({ ...before, proposals: [proposal('unknown-status', [visitor])] }), `Demonstration data: ${unavailable}`)
  assert.equal(housingReviewSummary({ ...before, proposals: ['approved', 'withdrawn', 'closed'].map(status => proposal(status, [visitor])) }), 'Demonstration data: No assigned requests are waiting')
  assert.equal(housingReviewSummary({ ...before, proposals: [proposal('pending', [visitor])] }), 'Demonstration data: 1 request awaiting this office')
  for (const language of ['en-US', 'es-US']) {
    store.setPreferences({ language, locale: language })
    for (const card of mobileCards(store.getState(), store.meta).cards) {
      assert.equal(store.ask(card.questions[0]).ok, true)
      assert.equal(store.getState().route, 'housing-home')
      assert.equal(store.getState().answer.action.route, 'housing')
      assert.equal(store.getState().answer.title, language === 'en-US' ? 'Open Housing' : 'Abrir Housing')
    }
  }
  assert.deepEqual(store.getState().housingRule, before.housingRule)
  assert.deepEqual(store.getState().roommateRule, before.roommateRule)
  assert.equal(store.getState().ledger.length, before.ledger.length)
  assert.match(summaries(store.getState(), store.meta).availability, /^Datos de demostración:/)
})


test('the existing read-navigation assistant also supports the factory’s minimal context adapter', () => {
  const result = housingCoordinatorModule.assistant.ask({ nowIso: () => '2026-12-21T12:00:00Z', routes: () => housingCoordinatorModule.routes }, 'Show housing availability')
  assert.equal(result.ok, true)
  assert.deepEqual(result.patch.answer.action, { label: 'Open Housing', route: 'housing' })
})
