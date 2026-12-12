import test from 'node:test'
import assert from 'node:assert/strict'
import { branchNameFor, decisionScore, indexPlan, nextSteps, rankOpenSteps, readiness, rollup, serialHolders, slugify, transitiveDependents } from './plan.js'

const open = (id, overrides = {}) => ({
  id, title: `Step ${id}`, summary: 's', status: 'incomplete', modules: ['alpha'],
  effort: { size: 'M' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], ...overrides,
})
const done = (id) => ({ id, title: `Done ${id}`, summary: 's', status: 'complete', modules: ['alpha'], evidence: ['x'] })
const plan = {
  workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [
    done('1.1.1'),
    open('1.1.2', { dependsOn: ['1.1.1'], effort: { size: 'XS' }, value: { score: 5, why: 'w' } }),
    open('1.1.3', { dependsOn: ['1.1.2'], effort: { size: 'XL' }, risk: { level: 'high', notes: 'n' }, value: { score: 5, why: 'w' }, status: 'roadmap' }),
    open('1.1.4', { effort: { size: 'S' }, value: { score: 2, why: 'w' }, modules: ['beta'], scope: { crossModuleReason: 'x' } }),
  ] }] }],
}
const index = indexPlan(plan)

test('decision score is value per effort point, discounted by risk', () => {
  assert.equal(decisionScore(plan.workstreams[0].epics[0].steps[1]), 50)
  assert.equal(decisionScore(plan.workstreams[0].epics[0].steps[2]), 3.8)
  assert.equal(decisionScore(plan.workstreams[0].epics[0].steps[0]), null)
})

test('readiness reports unfinished and unknown prerequisites', () => {
  assert.equal(readiness(index, '1.1.2').ready, true)
  const blocked = readiness(index, '1.1.3')
  assert.equal(blocked.ready, false)
  assert.deepEqual(blocked.blockers.map((b) => b.id), ['1.1.2'])
  assert.equal(readiness(index, '9.9.9').exists, false)
  assert.equal(readiness(index, '1.1.1').ready, false, 'a complete step cannot be started')
})

test('ranking hides blocked work by default and orders by score', () => {
  assert.deepEqual(rankOpenSteps(index).map((r) => r.id), ['1.1.2', '1.1.4'])
  assert.deepEqual(rankOpenSteps(index, { includeBlocked: true }).map((r) => r.id), ['1.1.2', '1.1.4', '1.1.3'])
  assert.deepEqual(rankOpenSteps(index, { module: 'beta' }).map((r) => r.id), ['1.1.4'])
  assert.deepEqual(nextSteps(index, 1).map((r) => r.id), ['1.1.2'])
})

test('dependents are found transitively', () => {
  assert.deepEqual(transitiveDependents(index, '1.1.1'), ['1.1.2', '1.1.3'])
})

test('rollup counts by status and sums remaining effort points', () => {
  const { overall, modules } = rollup(index)
  assert.equal(overall.total, 4)
  assert.equal(overall.complete, 1)
  assert.equal(overall.roadmap, 1)
  assert.equal(overall.remainingPoints, 1 + 8 + 2)
  assert.equal(modules.alpha.complete, 1)
  assert.equal(modules.beta.open, 1)
})

test('branch names are step/<id>-<slug> and stay short', () => {
  assert.equal(slugify('Fix: the Thing (v2)!'), 'fix-the-thing-v2')
  assert.match(branchNameFor('2.3.1', { title: 'A '.repeat(60) }), /^step\/2\.3\.1-[a-z0-9-]{1,40}$/)
})

test('phase tags inherit through plan ancestry and beta always precedes post-beta, including active work', () => {
  const fixture = { workstreams: [{ id: '1', tags: ['beta'], epics: [{ id: '1.1', steps: [
    open('1.1.1', { tags: ['post-beta'], effort: { size: 'XS' }, value: { score: 5 }, status: 'in_progress' }),
    open('1.1.2', { effort: { size: 'XL' }, value: { score: 1 } }),
  ] }] }] }
  const index = indexPlan(fixture)
  assert.equal(index.steps.get('1.1.2').phase, 'beta')
  assert.equal(index.steps.get('1.1.1').phase, 'post-beta')
  assert.deepEqual(rankOpenSteps(index).map((row) => row.id), ['1.1.2', '1.1.1'])
  assert.deepEqual(nextSteps(index).map((row) => row.id), ['1.1.2', '1.1.1'])
})

const serialPlan = {
  workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [
    open('1.1.1', { serial: 'kernel-css' }),
    open('1.1.2', { serial: 'kernel-css', value: { score: 5, why: 'w' } }),
    open('1.1.3', { serial: 'other-file' }),
    open('1.1.4'),
  ] }] }],
}

test('a step in a serial group is hidden and marked while another step in the group is claimed', () => {
  const held = indexPlan(serialPlan, { claims: { '1.1.1': ['step/1.1.1-a'] } })
  assert.deepEqual(serialHolders(held, '1.1.2').map((h) => h.id), ['1.1.1'])
  assert.deepEqual(serialHolders(held, '1.1.2')[0].branches, ['step/1.1.1-a'])
  assert.deepEqual(rankOpenSteps(held).map((r) => r.id), ['1.1.1', '1.1.3', '1.1.4'], 'the group-mate of the claimed step leaves the ready list; the claimed step, other groups and ungrouped steps stay')
  const all = rankOpenSteps(held, { includeBlocked: true })
  assert.deepEqual(all.find((r) => r.id === '1.1.2').serial, { group: 'kernel-css', holders: serialHolders(held, '1.1.2') })
  assert.equal(all.find((r) => r.id === '1.1.4').serial, null)
})

test('serial never blocks the claimed step itself, an unclaimed group, or a plan without serial', () => {
  const held = indexPlan(serialPlan, { claims: { '1.1.1': ['step/1.1.1-a'] } })
  assert.deepEqual(serialHolders(held, '1.1.1'), [], 'a step its own branch claims is already running')
  assert.deepEqual(serialHolders(indexPlan(serialPlan), '1.1.2'), [], 'no claim, no holder')
  assert.deepEqual(serialHolders(held, '1.1.3'), [], 'another group is unaffected')
  assert.deepEqual(rankOpenSteps(indexPlan(plan)).map((r) => r.id), rankOpenSteps(index).map((r) => r.id))
  const doneHolder = indexPlan({ workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [done('1.1.1'), open('1.1.2', { serial: 'g' })] }] }] }, { claims: { '1.1.1': ['step/1.1.1-a'] } })
  assert.deepEqual(serialHolders(doneHolder, '1.1.2'), [], 'a completed step cannot hold a group')
})
