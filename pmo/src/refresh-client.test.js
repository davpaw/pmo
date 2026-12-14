import test from 'node:test'
import assert from 'node:assert/strict'
import { indexPlan } from './plan.js'
import { humanDecisions } from './human-decisions.js'
import { createRefreshTask, createFactsRefresher, createPrRefresher, refreshMessage } from './refresh-client.js'
const makePlan = status => ({ workstreams: [{ id: '1', title: 'W', epics: [{ id: '1.1', title: 'E', steps: [{ id: '1.1.1', title: 'Current decision', kind: 'decision', status, modules: ['pmo'], questions: [{ id: 'q', blocking: true, ask: 'Choose an option' }] }] }] }] })
const context = () => { const plan = makePlan('roadmap'); return { plan, index: indexPlan(plan), catalog: {} } }
const response = body => ({ ok: true, json: async () => body })
const snapshot = plan => ({ generatedAt: new Date().toISOString(), approvedPlan: plan, catalog: { modules: [], capabilities: [] }, canonicalHead: 'a'.repeat(40) })

test('refresh visibly starts, coalesces duplicate clicks, then performs a queued manual force', async () => {
  const ctx = context(), calls = [], renders = []
  let release
  const refresh = createRefreshTask({ ctx, name: 'prs', render: () => renders.push(ctx.refresh.prs.status), now: () => '2026-12-14T12:00:00Z', run: force => { calls.push(force); return force ? 'Forced sync complete.' : new Promise(resolve => { release = () => resolve('Cached read complete.') }) } })
  const background = refresh()
  assert.equal(ctx.refresh.prs.status, 'loading')
  assert.equal(refresh(), background)
  await Promise.resolve()
  const forced = refresh(true)
  assert.equal(refresh(true), forced)
  release()
  await forced
  assert.deepEqual(calls, [false, true])
  assert.match(refreshMessage(ctx.refresh.prs), /Forced sync complete.*Checked 2026/)
  assert.ok(renders.includes('loading') && renders.includes('success'))
})

test('facts refresh works off a step route and updates current canonical decisions and catalog', async () => {
  const ctx = context(), urls = []
  const refresh = createFactsRefresher({ ctx, render() {}, fetcher: async url => { urls.push(url); return response(snapshot(makePlan('complete'))) } })
  await refresh()
  assert.deepEqual(urls, ['/api/pmo/snapshot'])
  assert.equal(humanDecisions(ctx.index).steps.length, 0)
  assert.deepEqual(ctx.catalog.modules, [])
  assert.equal(ctx.refresh.facts.status, 'success')
})

test('a different local ref cannot roll back a newer verified approved plan', async () => {
  const ctx = context()
  ctx.plan = makePlan('complete')
  ctx.index = indexPlan(ctx.plan, { pullRequests: { schemaVersion: 1, ok: true, repository: 'owner/repo', checkedAt: new Date().toISOString(), mainOid: 'b'.repeat(40), approvedPlan: ctx.plan, pullRequests: [] } })
  await createFactsRefresher({ ctx, render() {}, fetcher: async () => response(snapshot(makePlan('roadmap'))) })()
  assert.equal(humanDecisions(ctx.index).steps.length, 0)
})

test('PR refresh replaces the decision index and removes verified resolved scope decisions', async () => {
  const ctx = context()
  let done = false
  const refresh = createPrRefresher({ ctx, render() {}, fetcher: async () => response({ pullRequests: { schemaVersion: 1, ok: true, repository: 'owner/repo', checkedAt: new Date().toISOString(), approvedPlan: makePlan(done ? 'complete' : 'roadmap'), pullRequests: [{ number: 7, kind: 'plan', title: 'Scope approval', state: done ? 'MERGED' : 'OPEN', mergeVerified: done, blocks: [], url: 'https://example.test/pr/7' }, { number: 8, kind: 'delivery', state: 'OPEN', blocks: [] }] } }) })
  await refresh()
  assert.equal(humanDecisions(ctx.index).steps.length, 1)
  assert.equal(humanDecisions(ctx.index).pullRequests.length, 1)
  done = true
  await refresh(true)
  assert.equal(humanDecisions(ctx.index).steps.length, 0)
  assert.equal(humanDecisions(ctx.index).pullRequests.length, 0)
})

test('failed or static-host refreshes show an error and never retain newly verified labels', async () => {
  const ctx = context()
  ctx.live = { facts: { secret: 'old local facts' } }
  const refresh = createFactsRefresher({ ctx, render() {}, fetcher: async () => { throw Error('fixture failure') } })
  assert.equal(await refresh(), false)
  assert.equal(ctx.live, null)
  assert.equal(ctx.refresh.facts.status, 'error')
  assert.match(refreshMessage(ctx.refresh.facts), /failed/)
  assert.doesNotMatch(refreshMessage(ctx.refresh.facts), /fixture failure/)
})

test('changing brief routes during an in-flight snapshot queues the latest requested scope', async () => {
  const ctx = context(), urls = []
  let id = '1.1.1', release
  const refresh = createFactsRefresher({ ctx, render() {}, stepId: () => id, fetcher: url => { urls.push(url); return urls.length === 1 ? new Promise(resolve => { release = () => resolve(response(snapshot(makePlan('roadmap')))) }) : Promise.resolve(response(snapshot(makePlan('complete')))) } })
  const first = refresh()
  await Promise.resolve()
  id = '1.1.2'; const latest = refresh()
  release(); await first; await latest
  assert.deepEqual(urls, ['/api/pmo/snapshot?step=1.1.1', '/api/pmo/snapshot?step=1.1.2'])
})
