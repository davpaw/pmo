import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate, loadData, parseArgs, run } from '../cli.js'
import { currentBranch, git } from './git.js'

const DATA = fileURLToPath(new URL('../../data/', import.meta.url))

const step = (id, overrides = {}) => ({
  id, title: `Step ${id}`, summary: 's', status: 'incomplete', modules: ['alpha'],
  effort: { size: 'M' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], onboarding: 'none', ...overrides,
})
const fixturePlan = () => ({
  version: 1,
  workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [
    { id: '1.1.1', title: 'Done', summary: 's', status: 'complete', modules: ['alpha'], evidence: ['packages/alpha/src/a.js'] },
    step('1.1.2', { dependsOn: ['1.1.1'] }),
    step('1.1.3', { dependsOn: ['1.1.2'] }),
  ] }] }],
})

const sandbox = () => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-test-'))
  const sh = (...args) => git(root, args)
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  sh('init', '-q', '-b', 'main')
  sh('config', 'user.email', 'pmo@example.com')
  sh('config', 'user.name', 'pmo')
  sh('config', 'commit.gpgsign', 'false')
  for (const name of ['project.json', 'guardrails.json']) write(`packages/pmo/data/${name}`, readFileSync(join(DATA, name), 'utf8'))
  // The fixture has its own packages, so the real project's module renames do not apply to it.
  const fixtureProject = JSON.parse(readFileSync(join(DATA, 'project.json'), 'utf8'))
  if (fixtureProject.moduleRenames) { delete fixtureProject.moduleRenames; write('packages/pmo/data/project.json', `${JSON.stringify(fixtureProject, null, 2)}\n`) }
  write('packages/pmo/data/plan.json', JSON.stringify(fixturePlan(), null, 2))
  write('packages/pmo/data/catalog.generated.json', JSON.stringify({ modules: [], capabilities: [], agents: [] }))
  write('packages/alpha/package.json', '{"name":"@highered/alpha"}')
  write('packages/alpha/src/a.js', 'export const a = 1\n')
  write('packages/beta/package.json', '{"name":"@highered/beta"}')
  write('packages/beta/src/b.js', 'export const b = 1\n')
  mkdirSync(join(root, 'node_modules'))
  sh('add', '-A')
  sh('commit', '-q', '-m', 'init')
  const lines = []
  const errors = []
  const out = { log: (m) => lines.push(String(m)), error: (m) => errors.push(String(m)) }
  const pmo = (...argv) => run(argv, { root, out })
  const commit = (message) => { sh('add', '-A'); sh('commit', '-q', '-m', message) }
  return { root, sh, write, lines, errors, pmo, commit, text: () => [...lines, ...errors].join('\n'), cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

test('flags parse with values only where declared', () => {
  const args = parseArgs(['check', '--for-pr', '--base', 'origin/main', '--branch=step/1.1.1-x'])
  assert.deepEqual(args.positional, ['check'])
  assert.deepEqual(args.flags, { 'for-pr': true, base: 'origin/main', branch: 'step/1.1.1-x' })
})

test('start refuses a blocked step, then creates the isolated branch for a ready one', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('start', '1.1.3'), 1)
  assert.match(s.text(), /waiting on 1\.1\.2/)
  assert.equal(currentBranch(s.root), 'main')

  assert.equal(await s.pmo('start', '1.1.2', '--dry-run'), 0)
  assert.equal(currentBranch(s.root), 'main', 'dry run changes nothing')
  assert.match(s.text(), /git switch -c step\/1\.1\.2-step-1-1-2/)

  assert.equal(await s.pmo('start', '1.1.2'), 0)
  assert.equal(currentBranch(s.root), 'step/1.1.2-step-1-1-2')
})

test('start refuses a dirty tree and an already claimed step', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  s.write('packages/alpha/src/wip.js', 'export {}\n')
  assert.equal(await s.pmo('start', '1.1.2'), 1)
  assert.match(s.text(), /uncommitted changes/)
  s.commit('wip')
  s.sh('branch', 'step/1.1.2-someone-else')
  s.lines.length = 0
  s.errors.length = 0
  assert.equal(await s.pmo('start', '1.1.2'), 1)
  assert.match(s.text(), /already claimed by branch step\/1\.1\.2-someone-else/)
})

test('validate accepts a package an open step is creating, notes it as pending, and rejects it once that step is gone', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  const plan = fixturePlan()
  const steps = plan.workstreams[0].epics[0].steps
  steps.push(step('1.1.4', { scope: { extra: ['packages/gamma/**'] } }), step('1.1.5', { modules: ['gamma'] }))
  s.write('packages/pmo/data/plan.json', JSON.stringify(plan, null, 2))
  await s.pmo('validate')
  assert.doesNotMatch(s.text(), /unknown module/)
  assert.match(s.text(), /note: pending package "gamma": not in the catalog yet; open step 1\.1\.4 declares packages\/gamma\/\*\*; named by 1\.1\.5/)
  s.lines.length = 0
  s.errors.length = 0
  steps.splice(3, 1)
  s.write('packages/pmo/data/plan.json', JSON.stringify(plan, null, 2))
  assert.equal(await s.pmo('validate'), 1)
  assert.match(s.text(), /step 1\.1\.5: unknown module "gamma"/)
  assert.doesNotMatch(s.text(), /pending package/)
})

test('check passes inside scope and fails outside it, on commits and on imports', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('start', '1.1.2'), 0)

  s.write('packages/alpha/src/a.js', 'export const a = 2\n')
  s.commit('[1.1.2] change alpha')
  s.errors.length = 0
  assert.equal(await s.pmo('check'), 0, s.text())

  s.write('packages/beta/src/b.js', 'export const b = 2\n')
  assert.equal(await s.pmo('check'), 1)
  assert.match(s.text(), /\[out-of-scope\] packages\/beta\/src\/b\.js/)
  s.sh('checkout', '--', 'packages/beta/src/b.js')

  s.write('packages/alpha/src/c.js', "import { b } from '../../beta/src/b.js'\n")
  s.errors.length = 0
  assert.equal(await s.pmo('check'), 1)
  assert.match(s.text(), /deep-import/)
  s.write('packages/alpha/src/c.js', 'export const c = 1\n')
  s.commit('not tagged')
  s.errors.length = 0
  assert.equal(await s.pmo('check'), 1)
  assert.match(s.text(), /\[commit\] Commit subject must start with "\[1\.1\.2\] "/)
})

test('check blocks main and unmanaged branch names', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('check'), 1)
  assert.match(s.text(), /protected/)
  s.errors.length = 0
  assert.equal(await s.pmo('check', '--branch', 'feature/x'), 1)
  assert.match(s.text(), /does not match step/)
})

test('a step branch may only complete its own step, and --for-pr demands evidence', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('start', '1.1.2'), 0)

  const edit = (mutate) => {
    const plan = JSON.parse(readFileSync(join(s.root, 'packages/pmo/data/plan.json'), 'utf8'))
    mutate(plan.workstreams[0].epics[0].steps)
    s.write('packages/pmo/data/plan.json', JSON.stringify(plan, null, 2))
  }
  edit((steps) => { steps[2].title = 'sneaky rename' })
  assert.equal(await s.pmo('check'), 1)
  assert.match(s.text(), /1\.1\.3 changed/)

  s.sh('checkout', '--', 'packages/pmo/data/plan.json')
  s.errors.length = 0
  assert.equal(await s.pmo('check', '--for-pr'), 1)
  assert.match(s.text(), /Mark it complete with evidence/)

  edit((steps) => Object.assign(steps[1], { status: 'complete', evidence: ['packages/alpha/src/a.js'], completedAt: '2026-10-20' }))
  s.commit('[1.1.2] finish')
  s.errors.length = 0
  assert.equal(await s.pmo('check', '--for-pr'), 0, s.text())
})

test('commit-msg hook accepts a tagged subject and rejects others', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('start', '1.1.2'), 0)
  s.write('../msg-ok', '[1.1.2] good subject\n')
  s.write('../msg-bad', 'no tag here\n')
  assert.equal(await s.pmo('hook', 'commit-msg', join(s.root, '../msg-ok')), 0)
  assert.equal(await s.pmo('hook', 'commit-msg', join(s.root, '../msg-bad')), 1)
  rmSync(join(s.root, '../msg-ok'))
  rmSync(join(s.root, '../msg-bad'))
})

test('pre-commit hook inspects staged files only', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('start', '1.1.2'), 0)
  s.write('packages/beta/src/b.js', 'export const b = 3\n')
  assert.equal(await s.pmo('hook', 'pre-commit'), 0, 'unstaged changes are not judged')
  s.sh('add', 'packages/beta/src/b.js')
  assert.equal(await s.pmo('hook', 'pre-commit'), 1)
  const { problems } = evaluate({ root: s.root, data: loadData(s.root), branchName: currentBranch(s.root), staged: true, commits: false })
  assert.equal(problems[0].section, 'out-of-scope')
})

test('hooks install points git at .githooks', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('hooks', 'install'), 0)
  assert.equal(s.sh('config', 'core.hooksPath'), '.githooks')
})

test('status, list, next and brief run against a minimal repository', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('status'), 0)
  assert.match(s.text(), /1 complete/)
  assert.equal(await s.pmo('list', '--status', 'incomplete'), 0)
  assert.equal(await s.pmo('next'), 0)
  assert.match(s.text(), /1\.1\.2/)
  assert.equal(await s.pmo('brief', '1.1.2', '--no-facts'), 0)
  assert.match(s.text(), /# Step 1\.1\.2: Step 1\.1\.2/)
  assert.equal(await s.pmo('brief', '9.9.9'), 1)
})

test('start reads prerequisites from its actual base, never the current branch plan', async (t) => {
  const s = sandbox(); t.after(s.cleanup)
  s.sh('switch', '-c', 'plan/only-here')
  const plan = fixturePlan()
  Object.assign(plan.workstreams[0].epics[0].steps[1], { status: 'complete', evidence: ['packages/alpha/src/a.js'] })
  s.write('packages/pmo/data/plan.json', JSON.stringify(plan)); s.commit('plan: local completion')
  assert.equal(await s.pmo('start', '1.1.3'), 1)
  assert.equal(currentBranch(s.root), 'plan/only-here')
  assert.match(s.text(), /waiting on 1.1.2/)
})

test('start resumes the owner with dirty work without checking out or discarding it', async (t) => {
  const s = sandbox(); t.after(s.cleanup)
  assert.equal(await s.pmo('start', '1.1.2'), 0)
  s.write('packages/alpha/src/a.js', 'export const a = 9')
  assert.equal(await s.pmo('start', '1.1.2'), 0)
  assert.match(s.text(), /Resuming/)
  assert.equal(readFileSync(join(s.root, 'packages/alpha/src/a.js'), 'utf8'), 'export const a = 9')
})

test('start fails closed when the remote refresh fails', async (t) => {
  const s = sandbox(); t.after(s.cleanup)
  s.sh('remote', 'add', 'origin', join(s.root, 'missing-remote'))
  assert.equal(await s.pmo('start', '1.1.2'), 1)
  assert.equal(currentBranch(s.root), 'main')
})

test('completed step branches are historical rather than active claims', async (t) => {
  const s = sandbox(); t.after(s.cleanup)
  const { claimsFor } = await import('./git.js')
  s.sh('branch', 'step/1.1.1-historical')
  assert.deepEqual(claimsFor(s.root, 'origin', '1.1.1'), [])
})


test('a pre-existing computed import cannot hide another computed import in a changed source', async (t) => {
  const s = sandbox(); t.after(s.cleanup)
  s.write('packages/alpha/src/a.js', 'export const load = (path) => import(path)\n')
  s.commit('legacy source')
  assert.equal(await s.pmo('start', '1.1.2'), 0)
  s.write('packages/alpha/src/a.js', 'export const load = (path) => import(path); export const other = (path) => import(path)\n')
  assert.equal(await s.pmo('check'), 1)
  assert.match(s.text(), /Computed module imports/)
})

test('cached prerequisite PRs appear in brief and next and prevent starting a step', async (t) => {
  const s = sandbox(); t.after(s.cleanup)
  s.write('packages/pmo/.data/pull-requests.json', JSON.stringify({ schemaVersion: 1, repository: 'davpaw/HigherEd', ok: true, checkedAt: new Date().toISOString(), pullRequests: [{ number: 99, kind: 'plan', title: 'Scope approval', state: 'OPEN', blocks: [{ id: '1.1.2', reason: 'Scope awaits merge' }] }] }))
  assert.equal(await s.pmo('brief', '1.1.2'), 0)
  assert.match(s.text(), /PR #99/)
  assert.match(s.text(), /Pull request blockers/)
  s.lines.length = 0; s.errors.length = 0
  assert.equal(await s.pmo('next'), 0)
  assert.ok(!s.text().includes('Step 1.1.2'))
  assert.equal(await s.pmo('start', '1.1.2', '--dry-run'), 1)
  assert.match(s.text(), /Cannot start step 1.1.2: PR #99/)
  assert.equal(currentBranch(s.root), 'main')
})

test('a serial group holds its other steps while one is claimed: next hides, brief names the holder, start refuses', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  const plan = fixturePlan()
  plan.workstreams[0].epics[0].steps = [plan.workstreams[0].epics[0].steps[0], step('1.1.2', { serial: 'shared-css' }), step('1.1.3', { serial: 'shared-css' }), step('1.1.4')]
  s.write('packages/pmo/data/plan.json', JSON.stringify(plan, null, 2))
  s.commit('serial plan')
  const fresh = () => { s.lines.length = 0; s.errors.length = 0 }

  assert.equal(await s.pmo('next'), 0)
  assert.match(s.text(), /1\.1\.3/, 'nothing is claimed, so every step is offered')
  fresh()

  s.sh('branch', 'step/1.1.2-holder')
  assert.equal(await s.pmo('next'), 0)
  assert.doesNotMatch(s.text(), /1\.1\.3 /, 'the group-mate of a claimed step is not offered')
  assert.match(s.text(), /1\.1\.4/, 'an ungrouped step still is')
  fresh()

  assert.equal(await s.pmo('next', '--all'), 0)
  assert.match(s.text(), /1\.1\.3.*\[serial shared-css: held by 1\.1\.2\]/)
  fresh()

  assert.equal(await s.pmo('brief', '1.1.3', '--no-facts'), 0)
  assert.match(s.text(), /## Serial group: shared-css[\s\S]*held by 1\.1\.2 Step 1\.1\.2 on step\/1\.1\.2-holder/)
  fresh()

  assert.equal(await s.pmo('start', '1.1.3'), 1)
  assert.match(s.text(), /serial group shared-css is held by 1\.1\.2 \(step\/1\.1\.2-holder\)/)
  assert.equal(s.sh('branch', '--list', 'step/1.1.3-*'), '', 'no branch was created')
  fresh()

  s.sh('branch', '-D', 'step/1.1.2-holder')
  assert.equal(await s.pmo('start', '1.1.3'), 0, 'once the holder is gone the group is free')
})
