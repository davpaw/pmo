import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from '../cli.js'
import { expandPlan, isStub } from '../archive-stub.js'
import { loadKnowledge } from './agent-sources.js'
import { archiveText, archiveWorkstream, expandPlanFromDisk, expandPlanFromRef, expandPlanWith, sha256 } from './archive.js'
import { git } from './git.js'

const MODULES = { alpha: { title: 'Alpha', summary: 's', kind: 'platform', maturity: 'prototype', owns: ['packages/alpha/**'], dependsOn: [], tags: [] } }
const DATA = fileURLToPath(new URL('../../data/', import.meta.url))
const PLAN = 'packages/pmo/data/plan.json'
const DONE = (id, extra = {}) => ({ id, title: `Done ${id}`, summary: `Summary of ${id}`, status: 'complete', modules: ['alpha'], evidence: ['packages/alpha/src/a.js'], completedAt: '2026-11-01', ...extra })
const OPEN = { id: '1.1.4', title: 'Open', summary: 's', status: 'roadmap', modules: ['alpha'], dependsOn: ['1.1.2'], effort: { size: 'S' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], onboarding: 'none' }
const fixturePlan = () => ({ version: 1, updated: '2026-11-01', workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [DONE('1.1.1'), DONE('1.1.2', { dependsOn: ['1.1.1'] }), DONE('1.1.3'), OPEN] }] }] })

const sandbox = (branch = 'plan/archive') => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-readers-'))
  const sh = (...args) => git(root, args)
  const write = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text) }
  sh('init', '-q', '-b', 'main'); sh('config', 'user.email', 'pmo@example.com'); sh('config', 'user.name', 'pmo'); sh('config', 'commit.gpgsign', 'false')
  // The host's real project.json without its module renames (they name packages this sandbox lacks), and its guardrails.
  write('packages/pmo/data/project.json', JSON.stringify({ ...JSON.parse(readFileSync(join(DATA, 'project.json'), 'utf8')), moduleRenames: [] }))
  write('packages/pmo/data/guardrails.json', readFileSync(join(DATA, 'guardrails.json'), 'utf8'))
  write(PLAN, `${JSON.stringify(fixturePlan(), null, 2)}\n`)
  write('packages/pmo/data/catalog.generated.json', JSON.stringify({ modules: Object.entries(MODULES).map(([id, module]) => ({ id, ...module, exists: true, dependents: [] })) }))
  write('packages/pmo/data/modules.json', JSON.stringify({ version: 1, modules: MODULES }))
  write('packages/alpha/package.json', '{"name":"@x/alpha"}'); write('packages/alpha/src/a.js', 'export const a = 1\n')
  sh('add', '-A'); sh('commit', '-q', '-m', 'init')
  if (branch !== 'main') sh('switch', '-q', '-c', branch)
  const lines = []
  const out = { log: (m) => lines.push(String(m)), error: (m) => lines.push(String(m)) }
  return {
    root, sh, write, lines,
    pmo: async (...argv) => { lines.length = 0; const code = await run(argv, { root, out }); return { code, text: lines.join('\n') } },
    plan: () => JSON.parse(readFileSync(join(root, PLAN), 'utf8')),
    dataDir: join(root, 'packages/pmo/data'),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}
const archived = (box) => { const result = archiveWorkstream({ planText: readFileSync(join(box.root, PLAN), 'utf8'), workstreamId: '1' }); box.write('packages/pmo/data/archive/1.json', result.archive); box.write(PLAN, result.text); return result }

test('list, status, next and brief give the same answers for a plan and the same plan archived', async (t) => {
  const box = sandbox(); t.after(box.cleanup)
  const commands = [['list'], ['list', '--status', 'complete'], ['status'], ['next'], ['brief', '1.1.4']]
  const before = []
  for (const argv of commands) before.push(await box.pmo(...argv))
  archived(box)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'plan: archive') // the brief reports a dirty tree, so both runs see a clean one
  assert.ok(box.plan().workstreams[0].epics[0].steps.slice(0, 3).every(isStub))
  for (const [i, argv] of commands.entries()) {
    const after = await box.pmo(...argv)
    assert.deepEqual(after, before[i], `pmo ${argv.join(' ')} differs once the plan is archived`)
  }
})

test('the agent knowledge answers the same for an archived step', (t) => {
  const box = sandbox(); t.after(box.cleanup)
  const ask = () => JSON.stringify(loadKnowledge(box.root, { stepIds: ['1.1.1', '1.1.4'] }).plan ?? loadKnowledge(box.root, { stepIds: ['1.1.1', '1.1.4'] }))
  const before = ask()
  archived(box)
  assert.equal(ask(), before)
  assert.match(ask(), /Summary of 1\.1\.1/)
})

test('a plan read from a git ref is expanded from that ref\'s archive files', (t) => {
  const box = sandbox(); t.after(box.cleanup)
  const full = box.plan()
  archived(box)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'plan: archive')
  const raw = JSON.parse(box.sh('show', `HEAD:${PLAN}`))
  assert.ok(raw.workstreams[0].epics[0].steps.slice(0, 3).every(isStub))
  assert.deepEqual(expandPlanFromRef(raw, { root: box.root, ref: 'HEAD', directory: 'packages/pmo' }), full)
  // The ref before the archive had no archive files: its stubs, if any, stay stubs.
  assert.deepEqual(expandPlanFromRef(raw, { root: box.root, ref: 'HEAD~1', directory: 'packages/pmo' }), raw)
})

test('an edited or missing archive leaves the stub in place and is never read as history', (t) => {
  const box = sandbox(); t.after(box.cleanup)
  archived(box)
  const raw = box.plan()
  const good = readFileSync(join(box.dataDir, 'archive/1.json'), 'utf8')
  assert.equal(expandPlanFromDisk(raw, box.dataDir).workstreams[0].epics[0].steps.filter(isStub).length, 0)
  assert.equal(expandPlanWith(raw, () => good.replace('Done 1.1.1', 'Done X')).workstreams[0].epics[0].steps.filter(isStub).length, 3, 'a hash mismatch keeps every stub')
  assert.equal(expandPlanWith(raw, () => null).workstreams[0].epics[0].steps.filter(isStub).length, 3, 'a missing file keeps every stub')
  assert.equal(expandPlanWith(raw, () => { throw new Error('unreadable') }).workstreams[0].epics[0].steps.filter(isStub).length, 3)
  const stepIds = expandPlan(raw, () => null).workstreams[0].epics[0].steps.map((s) => s.id)
  assert.deepEqual(stepIds, ['1.1.1', '1.1.2', '1.1.3', '1.1.4'], 'no step disappears')
})

test('a faithful archive passes the integrity check on a step branch and a changed record fails it', async (t) => {
  const box = sandbox('step/1.1.4-open'); t.after(box.cleanup)
  const result = archived(box)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', '[1.1.4] archive')
  const faithful = await box.pmo('check', '--base', 'main')
  assert.doesNotMatch(faithful.text, /plan-integrity|archive\]|differs from the step/, faithful.text)
  // Rewrite a record and recompute every hash, as a tamperer would.
  const rewritten = JSON.parse(result.archive)
  rewritten.steps[0].summary = 'quietly rewritten'
  const text = archiveText({ workstream: '1', steps: rewritten.steps })
  box.write('packages/pmo/data/archive/1.json', text)
  const plan = box.plan()
  for (const step of plan.workstreams[0].epics[0].steps.filter(isStub)) step.archived.sha256 = sha256(text)
  box.write(PLAN, `${JSON.stringify(plan, null, 2)}\n`)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', '[1.1.4] tamper')
  const tampered = await box.pmo('check', '--base', 'main')
  assert.equal(tampered.code, 1)
  assert.match(tampered.text, /1\.1\.1 changed|differs from the step on the base/, tampered.text)
})

test('the approved plan the pull-request sync records has archived steps in full', async (t) => {
  const { syncPullRequests } = await import('./pull-requests.js')
  const box = sandbox('main'); t.after(box.cleanup)
  const full = box.plan()
  archived(box)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'plan: archive')
  box.sh('update-ref', 'refs/remotes/origin/main', 'HEAD')
  const project = { repository: 'owner/repo', remote: 'origin', mainBranch: 'main', pmo: { directory: 'packages/pmo' } }
  const runGit = (args, options) => (args[0] === 'remote' ? 'https://github.com/owner/repo.git' : args[0] === 'fetch' ? '' : git(box.root, args, options))
  const state = syncPullRequests({ root: box.root, project, plan: box.plan(), gh: () => [], runGit, persist: false, previous: null })
  assert.equal(state.ok, true, JSON.stringify(state))
  assert.deepEqual(state.approvedPlan, full, 'the approved plan is the plan with its archived steps in full')
})

test('a plan with renamed modules archives faithfully, and a rewritten record still fails with the renames applied', async (t) => {
  const box = sandbox('main'); t.after(box.cleanup)
  // Steps were written with an old module id; the project renames it to alpha.
  const plan = box.plan(); for (const step of plan.workstreams[0].epics[0].steps.slice(0, 3)) step.modules = ['old-alpha']
  box.write(PLAN, `${JSON.stringify(plan, null, 2)}\n`)
  const project = JSON.parse(readFileSync(join(box.root, 'packages/pmo/data/project.json'), 'utf8'))
  project.moduleRenames = [{ from: 'old-alpha', to: 'alpha', fromPath: 'packages/old-alpha', toPath: 'packages/alpha', step: '1.1.1' }]
  box.write('packages/pmo/data/project.json', JSON.stringify(project))
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'renames')
  box.sh('switch', '-q', '-c', 'plan/archive')
  assert.equal((await box.pmo('archive', '--workstream', '1')).code, 0)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'plan: archive')
  const faithful = await box.pmo('check', '--base', 'main')
  assert.doesNotMatch(faithful.text, /\[archive\]/, faithful.text)
  const archive = JSON.parse(readFileSync(join(box.dataDir, 'archive/1.json'), 'utf8'))
  archive.steps[0].summary = 'quietly rewritten'
  const text = archiveText({ workstream: '1', steps: archive.steps })
  box.write('packages/pmo/data/archive/1.json', text)
  const stubbed = box.plan()
  for (const step of stubbed.workstreams[0].epics[0].steps.filter(isStub)) step.archived.sha256 = sha256(text)
  box.write(PLAN, `${JSON.stringify(stubbed, null, 2)}\n`)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'plan: tamper')
  const tampered = await box.pmo('check', '--base', 'main')
  assert.equal(tampered.code, 1)
  assert.match(tampered.text, /step 1\.1\.1: the archived record differs from the step on the base/, tampered.text)
})

test('a base that is already archived compares equal to an unchanged head, so only a real change fails', async (t) => {
  const box = sandbox('main'); t.after(box.cleanup)
  archived(box)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'plan: archive')
  box.sh('switch', '-q', '-c', 'step/1.1.4-open')
  box.write('packages/alpha/src/a.js', 'export const a = 2\n'); box.sh('add', '-A'); box.sh('commit', '-q', '-m', '[1.1.4] change')
  const result = await box.pmo('check', '--base', 'main')
  assert.doesNotMatch(result.text, /plan-integrity|changed\. Only step/, result.text)
})
