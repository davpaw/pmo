import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml, verifyLedger } from '@highered/ui-kernel'
import { policyModule } from './index.js'

const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = () => createHost({ modules: [policyModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('the policy module runs alone and opens on the studio', () => {
  const store = standalone()
  assert.equal(store.getState().role, 'policy')
  assert.equal(store.getState().route, 'studio')
  assert.equal(store.can('policy.author'), true)
  assert.equal(store.can('policy.review'), false)
  assert.match(page(store), /Policy studio/)
})

test('the author can draft and simulate, and the ledger records the draft', () => {
  const store = standalone()
  const before = store.getState().ledger.length
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.getState().ledger.length, before + 1)
  assert.equal(store.simulateDraft(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'simulated')
  assert.equal(verifyLedger(store.getState().ledger).ok, true)
})

test('bad values and duplicate drafts are refused with a reason', () => {
  const store = standalone()
  assert.equal(store.createDraft('pol-overload', 99).code, 'OUT_OF_RANGE')
  assert.equal(store.createDraft('pol-overload', 18).code, 'NO_CHANGE')
  assert.equal(store.createDraft('pol-overload', 20).ok, true)
  assert.equal(store.createDraft('pol-overload', 21).code, 'DRAFT_EXISTS')
  assert.equal(store.createDraft('missing', 1).code, 'NOT_FOUND')
})

test('a draft cannot be submitted until it has been simulated', () => {
  const store = standalone()
  const { id } = store.createDraft('pol-overload', 20)
  assert.equal(store.submitDraft(id).code, 'NOT_SIMULATED')
  store.simulateDraft(id)
  assert.equal(store.submitDraft(id).ok, true)
  assert.equal(store.getState().drafts[0].status, 'in-review')
})

test('the author cannot review or publish their own change alone', () => {
  const store = standalone()
  const { id } = store.createDraft('pol-overload', 20)
  store.simulateDraft(id)
  store.submitDraft(id)
  assert.equal(store.reviewDraft(id, 'approve', 'Looks fine').code, 'SEPARATION_OF_DUTIES')
  assert.equal(store.publishDraft(id).ok, false)
})

test('the policy author has no platform powers and asks only about policy', () => {
  const store = standalone()
  assert.equal(store.injectFault().code, 'POLICY_DENIED')
  assert.equal(store.can('ledger.verify'), false)
  store.ask('Show policy drafts')
  assert.equal(store.getState().answer.action.route, 'studio')
  store.ask('Is the platform healthy?')
  assert.equal(store.getState().answer.title, 'Try asking for a screen')
})

const response = (body, status = 200) => ({ status, json: async () => body })
const remote = (roles, handler) => createHost({
  modules: [policyModule],
  platform: {
    url: 'https://college.example',
    fetchImpl: async (url, options) => url.endsWith('/auth/session')
      ? response({ actor: { id: 'signed-in-person', roles } })
      : handler(new URL(url).pathname, options),
  },
})

test('configured workspace reads authorized inventory, retains filters and opens scoped details', async () => {
  const paths = []
  const policy = { id:'server-rule', title:'Server policy', version:3, objective:'Protect records', inventory:{state:'active',enforcement:'mapped'}, metadata:{ownerId:'owner',sources:[{id:'source',reference:'approved://source'}],workspaceIds:['records'],moduleIds:['records']} }
  const store = remote(['policy-author'], path => { paths.push(path); return response({rows:[policy],total:1,versions:1,groups:{active:1},at:'2026-12-05'}) })
  await store.ready
  assert.deepEqual(paths, ['/v1/platform/policy-assurance'])
  store.navigate('policy-library');await store.load()
  assert.equal(store.getState().remote,true)
  assert.match(page(store), /Server policy|Distinct policies/)
  assert.match(page(store), /data-form="policy-workspace-filters"/)
  assert.doesNotMatch(page(store), /Transfer overload limit|Create policy draft/)
  assert.equal(store.setViewState({policyFilters:{category:'privacy',groupBy:'workspace'}}).ok,true)
  store.navigate('policy-library')
  await store.load()
  assert.deepEqual(store.getState().viewState.policyFilters,{category:'privacy',groupBy:'workspace'})
  await store.meta.bindings.click['policy-workspace-open'](store,{dataset:{id:'server-rule'}})
  assert.match(page(store), /Authorized version history|approved:\/\/source/)
  assert.match(page(store), /data-form="policy-workspace-scope"/)
  await store.meta.bindings.click['policy-workspace-back'](store)
  assert.equal(store.getState().route,'policy-library')
  assert.equal(store.getState().viewState.policyFilters.category,'privacy')
  await store.refresh()
  assert.deepEqual(store.getState().viewState,{})
})

test('configured failures and denied identity never show seeded studio data or local mutations', async () => {
  for (const status of [206, 403, 404, 503]) {
    const store = remote(['policy-author'], () => response({ error: { code: `HTTP_${status}` } }, status))
    await store.ready
    assert.doesNotMatch(page(store), /Transfer overload limit|Create policy draft/)
    assert.equal(store.getState().resources['policy-workspace'].status === 'loaded', false)
    assert.equal(typeof store.createDraft, 'undefined')
  }
  const offline = remote(['policy-author'], () => { throw Error('offline') })
  await offline.ready
  assert.doesNotMatch(page(offline), /Transfer overload limit|Create policy draft/)
  const denied = remote(['student'], () => response({ active: [] }))
  await denied.ready
  assert.equal(denied.getState().identity.status, 'denied')
  assert.doesNotMatch(page(denied), /Transfer overload limit|Create policy draft/)

  const expired = remote(['policy-author'], () => response({ error: { code: 'SESSION_EXPIRED' } }, 401))
  await expired.ready
  assert.equal(expired.getState().actor, null)
  assert.doesNotMatch(page(expired), /Transfer overload limit|Create policy draft/)
})

