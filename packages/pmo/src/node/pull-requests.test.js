import test from 'node:test'
import assert from 'node:assert/strict'
import { listAllPullRequests, syncPullRequests } from './pull-requests.js'
const MAIN = 'a'.repeat(40), HEAD = 'b'.repeat(40), BASE = 'c'.repeat(40), MERGE = 'd'.repeat(40)
const project = { repository: 'owner/repo', remote: 'origin', mainBranch: 'main' }
const plan = { workstreams: [{ id: '1', title: 'w', summary: 's', epics: [{ id: '1.1', title: 'e', summary: 's', steps: [{ id: '1.1.1', title: 's', summary: 's', status: 'roadmap', modules: ['pmo'], effort: { size: 'S' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], onboarding: 'none' }] }] }] }
const changed = structuredClone(plan)
changed.workstreams[0].epics[0].steps[0].scope = { extra: ['x'] }
const raw = (number, extra = {}) => ({ number, title: 'Scope decision', state: 'OPEN', headRefName: 'plan/scope', headRefOid: HEAD, baseRefOid: MAIN, baseRefName: 'main', ...extra })
const setup = ({ merged = true, head = changed } = {}) => ({
  root: '/unused', project, plan, persist: false, previous: null, now: () => '2026-11-03T13:00:00Z',
  runGit: (args) => {
    if (args[0] === 'remote') return 'https://github.com/owner/repo.git'
    if (args[0] === 'fetch') return ''
    if (args[0] === 'rev-parse') return args.includes('--verify') ? HEAD : MAIN
    if (args[0] === 'merge-base') return args.includes('--is-ancestor') ? merged ? '' : null : BASE
    if (args[0] === 'show') return JSON.stringify(args[1].startsWith(HEAD) ? head : plan)
    throw Error('unexpected git request')
  },
})
test('discovers plan changes, delivery and main-verified merges through read-only gh/git adapters', () => {
  const result = syncPullRequests({ ...setup(), gh: () => [raw(1), raw(2, { headRefName: 'step/1.1.1-code' }), raw(3, { state: 'MERGED', mergeCommit: { oid: MERGE } })] })
  assert.equal(result.ok, true)
  assert.equal(result.pullRequests[0].blocks[0].id, '1.1.1')
  assert.equal(result.pullRequests[1].kind, 'delivery')
  assert.equal(result.pullRequests[1].stepId, '1.1.1')
  assert.equal(result.pullRequests[2].mergeVerified, true)
  assert.deepEqual(result.approvedPlan, plan)
  assert.equal(result.approvedPlan.workstreams[0].epics[0].steps[0].scope, undefined)
})
test('GitHub MERGED alone and merges into a different base cannot clear a prerequisite', () => {
  for (const options of [{ merged: false }, { merged: true }]) {
    const result = syncPullRequests({ ...setup(options), gh: () => [raw(1, { state: 'MERGED', baseRefName: 'main', mergeCommit: { oid: MERGE } })] })
    assert.equal(result.pullRequests[0].mergeVerified, options.merged)
  }
  const result = syncPullRequests({ ...setup({ merged: false }), gh: () => [raw(1, { state: 'MERGED', baseRefName: 'step/other', mergeCommit: { oid: MERGE } })] })
  assert.equal(result.pullRequests[0].mergeVerified, false)
})
const stacked = (number, extra = {}) => raw(number, { state: 'MERGED', headRefName: 'step/1.1.1-code', baseRefName: 'step/other', mergeCommit: { oid: MERGE }, ...extra })
const stackedSetup = ({ inMain = [], approved = plan } = {}) => ({
  ...setup(),
  runGit: (args, options) => {
    if (args[0] === 'merge-base' && args.includes('--is-ancestor')) return inMain.includes(args[2]) ? '' : null
    if (args[0] === 'show' && args[1].startsWith(MAIN)) return JSON.stringify(approved)
    return setup().runGit(args, options)
  },
})
test('a PR merged into a stacked base is verified once its head commit is in main', () => {
  const result = syncPullRequests({ ...stackedSetup({ inMain: [HEAD] }), gh: () => [stacked(1)] })
  assert.equal(result.pullRequests[0].mergeVerified, true)
})
test('a PR merged into a stacked base stays pending while its head commit is not in main', () => {
  const result = syncPullRequests({ ...stackedSetup({ inMain: [MERGE] }), gh: () => [stacked(1)] })
  assert.equal(result.pullRequests[0].mergeVerified, false)
})
test('a PR merged into a stacked base is verified when the approved plan on main dismisses it with a reason', () => {
  const approved = structuredClone(plan)
  approved.workstreams[0].epics[0].steps[0].dismissedPullRequests = [{ number: 1, reason: 'Superseded by a recovery PR' }, { number: 3, repository: 'other/repo', reason: 'Belongs to another repository' }]
  const result = syncPullRequests({ ...stackedSetup({ approved }), gh: () => [stacked(1), stacked(2), stacked(3)] })
  assert.deepEqual(result.pullRequests.map((p) => p.mergeVerified), [true, false, false])
})
test('an open or closed PR is never verified by head ancestry or a plan dismissal', () => {
  const approved = structuredClone(plan)
  approved.workstreams[0].epics[0].steps[0].dismissedPullRequests = [{ number: 1, reason: 'Superseded by a recovery PR' }, { number: 2, reason: 'Withdrawn by the owner' }]
  const result = syncPullRequests({ ...stackedSetup({ inMain: [HEAD], approved }), gh: () => [stacked(1, { state: 'OPEN' }), stacked(2, { state: 'CLOSED' })] })
  assert.deepEqual(result.pullRequests.map((p) => p.mergeVerified), [false, false])
})
test('auth or network failure preserves known blockers and exposes no command error or credentials', () => {
  const prior = syncPullRequests({ ...setup(), gh: () => [raw(1)] })
  const result = syncPullRequests({ ...setup(), previous: prior, gh: () => { throw Error('secret credential in provider error') } })
  assert.equal(result.ok, false)
  assert.equal(result.pullRequests[0].blocks[0].id, '1.1.1')
  assert.doesNotMatch(JSON.stringify(result), /secret credential/)
})
test('unreadable pending plan data reports incomplete discovery instead of dropping its blockers', () => {
  const result = syncPullRequests({ ...setup({ head: { not: 'a plan' } }), gh: () => [raw(1)] })
  assert.equal(result.pullRequests[0].discoveryError, true)
})
test('previously tracked or explicit prerequisites are fetched even outside the returned listing', () => {
  const prior = syncPullRequests({ ...setup(), gh: () => [raw(1)] })
  const calls = []
  const result = syncPullRequests({ ...setup(), previous: prior, gh: (args) => { calls.push(args); return args[1] === 'list' ? [] : raw(1, { state: 'CLOSED' }) } })
  assert.equal(result.pullRequests[0].state, 'CLOSED')
  assert.equal(result.pullRequests[0].blocks.length, 1)
  assert.equal(calls[1][1], 'view')
})

// A fake GitHub that returns the newest `limit` pull requests, optionally only those created at or before a date.
const archive = (count) => Array.from({ length: count }, (_, i) => ({ number: count - i, createdAt: new Date(Date.UTC(2026, 0, 1) + (count - i) * 1000).toISOString() }))
const fakeGh = (all) => (args) => {
  const limit = Number(args[args.indexOf('--limit') + 1]), at = args.includes('--search') ? args[args.indexOf('--search') + 1].replace('created:<=', '') : null
  return all.filter((item) => !at || Date.parse(item.createdAt) <= Date.parse(at)).slice(0, limit)
}
test('a listing of exactly the page size and of one more is read completely', () => {
  for (const count of [999, 1000, 1001, 2500]) assert.equal(listAllPullRequests(fakeGh(archive(count)), 'owner/repo').size, count, `${count}`)
  assert.equal(listAllPullRequests(fakeGh(archive(7)), 'owner/repo', 3).size, 7)
})
test('a failed, non-advancing or undated page is an error and never a complete listing', () => {
  const full = archive(5)
  assert.throws(() => listAllPullRequests(() => { throw Error('network') }, 'owner/repo', 3), /network/)
  assert.throws(() => listAllPullRequests((args) => (args.includes('--search') ? 'not a list' : full.slice(0, 3)), 'owner/repo', 3), /incomplete listing/)
  assert.throws(() => listAllPullRequests(() => full.slice(0, 3), 'owner/repo', 3), /incomplete listing/)
  assert.throws(() => listAllPullRequests(() => [{ number: 1 }, { number: 2 }, { number: 3 }], 'owner/repo', 3), /incomplete listing/)
})
test('sync past the page size keeps the earlier blockers instead of failing', () => {
  const result = syncPullRequests({ ...setup(), gh: (args) => (args[1] === 'list' ? fakeGh([...archive(1100).map((item) => raw(item.number, { createdAt: item.createdAt, state: 'CLOSED' }))])(args) : raw(1, { state: 'CLOSED' })) })
  assert.equal(result.ok, true)
  assert.equal(result.pullRequests.length, 1100)
})
