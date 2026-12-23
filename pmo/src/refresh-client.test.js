import test from 'node:test'
import assert from 'node:assert/strict'
import { indexPlan } from './plan.js'
import { humanDecisions } from './human-decisions.js'
import { createRefreshTask, createFactsRefresher, createPrRefresher, createRoadmapSnapshot, refreshMessage } from './refresh-client.js'
const makePlan = status => ({ workstreams: [{ id: '1', title: 'W', epics: [{ id: '1.1', title: 'E', steps: [{ id: '1.1.1', title: 'Current decision', kind: 'decision', status, modules: ['pmo'], questions: [{ id: 'q', blocking: true, ask: 'Choose an option' }] }] }] }] })
const context = () => { const plan = makePlan('roadmap'); return { plan, index: indexPlan(plan), catalog: {} } }
const response = body => ({ ok: true, json: async () => body })
const snapshot = plan => ({ generatedAt: new Date().toISOString(), approvedPlan: plan, catalog: { modules: [], capabilities: [] }, canonicalHead: 'a'.repeat(40) })
const multiPlan = () => ({ workstreams: [
  { id: '1', title: 'First', epics: [{ id: '1.1', title: 'One', steps: [{ id: '1.1.1', title: 'Done', status: 'complete', modules: ['pmo'] }, { id: '1.1.2', title: 'Roadmap', status: 'roadmap', modules: ['pmo'] }] }] },
  { id: '2', title: 'Second', epics: [{ id: '2.1', title: 'Two', steps: [{ id: '2.1.1', title: 'Also done', status: 'complete', modules: ['pmo'] }] }] },
] })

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

test('one canonical generation refreshes every workstream despite filters and cached PR plan data', async () => {
  const ctx = context(), canonical = multiPlan()
  const prs = { schemaVersion: 1, ok: true, repository: 'owner/repo', checkedAt: new Date().toISOString(), mainOid: 'b'.repeat(40), approvedPlan: makePlan('roadmap'), pullRequests: [] }
  ctx.index = indexPlan(ctx.plan, { pullRequests: prs })
  const refresh = createFactsRefresher({ ctx, render() {}, stepId: () => '1.1.1', fetcher: async url => { assert.equal(url, '/api/pmo/snapshot?step=1.1.1'); return response(snapshot(canonical)) }, now: () => '2026-12-23T12:00:00.000Z' })
  await refresh()
  assert.deepEqual([...ctx.index.steps.keys()], ['1.1.1', '1.1.2', '2.1.1'])
  assert.equal(ctx.index.steps.get('1.1.2').step.status, 'roadmap')
  assert.equal(ctx.index.steps.get('2.1.1').step.status, 'complete')
  assert.equal(ctx.index.pullRequests.mainOid, 'b'.repeat(40), 'PR tracking remains a separate overlay')
  assert.equal(ctx.roadmapSnapshot.index, ctx.index)
  assert.equal(ctx.roadmapSnapshot.index.plan, ctx.roadmapSnapshot.plan)
  assert.equal(ctx.roadmapSnapshot.rollup.overall.total, 3)
  assert.equal(ctx.roadmapSnapshot.rollup.overall.complete, 2)
  assert.equal(ctx.roadmapSnapshot.rollup.workstreams[1].counts.complete, 1)
  assert.equal(ctx.roadmapSnapshot.checkedAt, '2026-12-23T12:00:00.000Z')
  assert.match(refreshMessage(ctx.refresh.facts), /generated .*Checked 2026-12-23/)
  assert.ok(Object.isFrozen(ctx.roadmapSnapshot) && Object.isFrozen(ctx.plan) && Object.isFrozen(ctx.roadmapSnapshot.rollup))
  assert.ok(Object.isFrozen(ctx.index))
  assert.throws(() => ctx.index.steps.set('9.9.9', {}), /read-only/)
  ctx.index.prNow = Date.parse('2026-12-23T12:01:00.000Z')
  assert.equal(ctx.index.prNow, Date.parse('2026-12-23T12:01:00.000Z'), 'render freshness clock remains writable')
})

test('PR refresh updates decision tracking without becoming the roadmap plan source', async () => {
  const ctx = context()
  let done = false
  const refresh = createPrRefresher({ ctx, render() {}, fetcher: async () => response({ pullRequests: { schemaVersion: 1, ok: true, repository: 'owner/repo', checkedAt: new Date().toISOString(), approvedPlan: makePlan(done ? 'complete' : 'roadmap'), pullRequests: [{ number: 7, kind: 'plan', title: 'Scope approval', state: done ? 'MERGED' : 'OPEN', mergeVerified: done, blocks: [], url: 'https://example.test/pr/7' }, { number: 8, kind: 'delivery', state: 'OPEN', blocks: [] }] } }) })
  await refresh()
  assert.equal(humanDecisions(ctx.index).steps.length, 1)
  assert.equal(humanDecisions(ctx.index).pullRequests.length, 1)
  const roadmapPlan = ctx.plan
  done = true
  await refresh(true)
  assert.equal(ctx.plan, roadmapPlan)
  assert.equal(ctx.index.steps.get('1.1.1').step.status, 'roadmap')
  assert.equal(humanDecisions(ctx.index).steps.length, 1)
  assert.equal(humanDecisions(ctx.index).pullRequests.length, 0)
})

test('failed or static-host refreshes preserve the last good roadmap and clearly mark it stale', async () => {
  const ctx = context()
  ctx.live = { facts: { secret: 'old local facts' } }
  ctx.roadmapSnapshot = createRoadmapSnapshot({ plan: ctx.plan, generatedAt: '2026-12-23T11:00:00.000Z', checkedAt: '2026-12-23T11:00:01.000Z', canonicalHead: 'c'.repeat(40) })
  ctx.plan = ctx.roadmapSnapshot.plan
  ctx.index = ctx.roadmapSnapshot.index
  const lastGoodPlan = ctx.plan, lastGoodIndex = ctx.index, lastGoodSnapshot = ctx.roadmapSnapshot, lastGoodLive = ctx.live
  const refresh = createFactsRefresher({ ctx, render() {}, fetcher: async () => { throw Error('fixture failure') } })
  assert.equal(await refresh(), false)
  assert.equal(ctx.live, lastGoodLive)
  assert.equal(ctx.plan, lastGoodPlan)
  assert.equal(ctx.index, lastGoodIndex)
  assert.equal(ctx.roadmapSnapshot, lastGoodSnapshot)
  assert.equal(ctx.refresh.facts.status, 'error')
  assert.match(refreshMessage(ctx.refresh.facts), /last good roadmap snapshot is retained/)
  assert.match(refreshMessage(ctx.refresh.facts), /Last successful check 2026-12-23/)
  assert.doesNotMatch(refreshMessage(ctx.refresh.facts), /fixture failure/)
})

test('an older or incomplete canonical response cannot replace the last good snapshot', async () => {
  const ctx = context()
  ctx.roadmapSnapshot = createRoadmapSnapshot({ plan: ctx.plan, generatedAt: '2026-12-23T12:00:00.000Z', checkedAt: '2026-12-23T12:00:01.000Z', canonicalHead: 'c'.repeat(40) })
  ctx.plan = ctx.roadmapSnapshot.plan; ctx.index = ctx.roadmapSnapshot.index
  const snapshotBefore = ctx.roadmapSnapshot
  const old = { ...snapshot(makePlan('complete')), generatedAt: '2026-12-23T11:59:59.000Z' }
  assert.equal(await createFactsRefresher({ ctx, render() {}, fetcher: async () => response(old) })(), false)
  assert.equal(ctx.roadmapSnapshot, snapshotBefore)
  assert.equal(ctx.refresh.facts.status, 'error')
  assert.equal(await createFactsRefresher({ ctx, render() {}, fetcher: async () => response({ generatedAt: new Date().toISOString(), canonicalHead: 'd'.repeat(40) }) })(), false)
  assert.equal(ctx.roadmapSnapshot, snapshotBefore)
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
