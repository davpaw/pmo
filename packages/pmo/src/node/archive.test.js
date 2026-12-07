import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from '../cli.js'
import { isStub } from '../archive-stub.js'
import { git } from './git.js'
import { archiveText, archiveWorkstream, loadArchivedStep, sha256, verifyArchive } from './archive.js'

const FIXTURE_MODULES = { alpha: { title: 'Alpha', summary: 's', kind: 'platform', maturity: 'prototype', owns: ['packages/alpha/**'], dependsOn: [], tags: [] } }
const FIXTURE_CATALOG = { modules: Object.entries(FIXTURE_MODULES).map(([id, module]) => ({ id, ...module, exists: true, dependents: [] })) }
const DATA = fileURLToPath(new URL('../../data/', import.meta.url))
const PLAN = 'packages/pmo/data/plan.json'
const DONE = (id, extra = {}) => ({ id, title: `Done ${id}`, summary: 's', status: 'complete', modules: ['alpha'], evidence: ['packages/alpha/src/a.js'], completedAt: '2026-11-01', ...extra })
const OPEN = { id: '1.1.4', title: 'Open', summary: 's', status: 'roadmap', modules: ['alpha'], dependsOn: ['1.1.2'], effort: { size: 'S' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], onboarding: 'none' }
const fixturePlan = () => ({ version: 1, workstreams: [
  { id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [DONE('1.1.1'), DONE('1.1.2', { dependsOn: ['1.1.1'] }), DONE('1.1.3'), OPEN] }] },
  { id: '2', title: 'Other', summary: 's', epics: [{ id: '2.1', title: 'E', summary: 's', steps: [DONE('2.1.1')] }] },
] })

const sandbox = (branch = 'plan/archive') => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-archive-'))
  const sh = (...args) => git(root, args)
  const write = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text) }
  sh('init', '-q', '-b', 'main'); sh('config', 'user.email', 'pmo@example.com'); sh('config', 'user.name', 'pmo'); sh('config', 'commit.gpgsign', 'false')
  // The host's real project.json, without its module renames: they name packages this sandbox does not have.
  write('packages/pmo/data/project.json', JSON.stringify({ ...JSON.parse(readFileSync(join(DATA, 'project.json'), 'utf8')), moduleRenames: [] }))
  write('packages/pmo/data/guardrails.json', readFileSync(join(DATA, 'guardrails.json'), 'utf8'))
  write(PLAN, `${JSON.stringify(fixturePlan(), null, 2)}\n`)
  write('packages/pmo/data/catalog.generated.json', JSON.stringify(FIXTURE_CATALOG))
  write('packages/pmo/data/modules.json', JSON.stringify({ version: 1, modules: FIXTURE_MODULES }))
  write('packages/alpha/package.json', '{"name":"@x/alpha"}'); write('packages/alpha/src/a.js', 'export const a = 1\n')
  sh('add', '-A'); sh('commit', '-q', '-m', 'init')
  if (branch !== 'main') sh('switch', '-q', '-c', branch)
  const lines = [], errors = []
  const out = { log: (m) => lines.push(String(m)), error: (m) => errors.push(String(m)) }
  return {
    root, sh, write, text: () => [...lines, ...errors].join('\n'),
    pmo: (...argv) => run(argv, { root, out }),
    plan: () => JSON.parse(readFileSync(join(root, PLAN), 'utf8')),
    planText: () => readFileSync(join(root, PLAN), 'utf8'),
    dataDir: join(root, 'packages/pmo/data'),
    archive: (file) => readFileSync(join(root, 'packages/pmo/data', file), 'utf8'),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}
const stepsOf = (plan, ws = 0) => plan.workstreams[ws].epics[0].steps

test('pmo archive moves one workstream\'s complete steps into one deterministic archive and leaves stubs', async (t) => {
  const box = sandbox(); t.after(box.cleanup)
  const before = JSON.parse(box.planText())
  assert.equal(await box.pmo('archive', '--workstream', '1'), 0, box.text())
  const plan = box.plan()
  const [a, b, c, open] = stepsOf(plan)
  assert.ok(isStub(a) && isStub(b) && isStub(c))
  assert.equal(open.status, 'roadmap'); assert.deepEqual(open, OPEN, 'an open step is never archived or changed')
  assert.deepEqual(b.dependsOn, ['1.1.1'], 'a stub keeps dependsOn')
  assert.equal(isStub(stepsOf(plan, 1)[0]), false, 'another workstream is untouched')
  const text = box.archive('archive/1.json')
  assert.equal(a.archived.sha256, sha256(text))
  const archived = JSON.parse(text)
  assert.deepEqual(archived.steps.map((s) => s.id), ['1.1.1', '1.1.2', '1.1.3'])
  assert.deepEqual(archived.steps.map(({ id }) => id), stepsOf(before).filter((s) => s.status === 'complete').map((s) => s.id))
  for (const record of archived.steps) assert.deepEqual(record, stepsOf(before).find((s) => s.id === record.id), 'the record is the step, unchanged')
  assert.equal(text, archiveText({ workstream: '1', steps: archived.steps }), 'the same records always give the same bytes')
})

// The real guardrails name files that enforce them; `pmo validate` checks those exist, so the sandbox creates them.
const pathRefs = (guardrails) => Object.values(guardrails).filter(Array.isArray).flat().map((rule) => rule?.enforcement?.ref).filter((ref) => typeof ref === 'string' && /^[\w./-]+\.\w+$/.test(ref))

const withBeta = (box) => {
  // A second package and an open step in another workstream that names it, so the plan is still valid when alpha is gone.
  const plan = box.plan()
  plan.workstreams[0].epics[0].steps[3].modules = ['beta']
  for (const ref of pathRefs(JSON.parse(readFileSync(join(DATA, 'guardrails.json'), 'utf8')))) box.write(ref, '// guardrail enforcement reference\n')
  plan.workstreams[1].epics[0].steps = [{ ...OPEN, id: '2.1.2', dependsOn: ['2.1.1'], modules: ['beta'] }, DONE('2.1.1', { modules: ['beta'], evidence: ['packages/beta/src/b.js'] })]
  box.write(PLAN, `${JSON.stringify(plan, null, 2)}\n`)
  box.write('packages/beta/package.json', '{"name":"@x/beta"}'); box.write('packages/beta/src/b.js', 'export const b = 1\n')
  const modules = { ...FIXTURE_MODULES, beta: { ...FIXTURE_MODULES.alpha, title: 'Beta', owns: ['packages/beta/**'] } }
  box.write('packages/pmo/data/modules.json', JSON.stringify({ version: 1, modules }))
  box.write('packages/pmo/data/catalog.generated.json', JSON.stringify({ modules: Object.entries(modules).map(([id, module]) => ({ id, ...module, exists: true, dependents: [] })) }))
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'add beta')
}

test('validation passes with the package and evidence an archived step names gone, and fails when the archive is edited or missing', async (t) => {
  const box = sandbox(); t.after(box.cleanup)
  withBeta(box)
  await box.pmo('archive', '--workstream', '1')
  // Remove the package that every archived step in workstream 1 names.
  box.sh('rm', '-rq', 'packages/alpha')
  const modules = { beta: { ...FIXTURE_MODULES.alpha, title: 'Beta', owns: ['packages/beta/**'] } }
  box.write('packages/pmo/data/modules.json', JSON.stringify({ version: 1, modules }))
  const validated = await box.pmo('validate')
  assert.equal(validated, 0, box.text())
  assert.equal(await box.pmo('archive', '--check'), 0)
  // The same plan without archiving fails, which is what archiving is for.
  const full = sandbox(); t.after(full.cleanup)
  withBeta(full)
  full.sh('rm', '-rq', 'packages/alpha'); full.write('packages/pmo/data/modules.json', JSON.stringify({ version: 1, modules }))
  assert.equal(await full.pmo('validate'), 1)
  assert.match(full.text(), /unknown module "alpha"/)
  // An edited archive fails validation and loads nothing.
  const stub = stepsOf(box.plan())[0]
  box.write('packages/pmo/data/archive/1.json', box.archive('archive/1.json').replace('Done 1.1.1', 'Done 1.1.X'))
  assert.match(verifyArchive(box.dataDir, stub), /does not match its recorded sha256/)
  assert.equal(loadArchivedStep(box.dataDir, stub), null)
  assert.equal(await box.pmo('archive', '--check'), 1)
  assert.equal(await box.pmo('validate'), 1)
  rmSync(join(box.dataDir, 'archive/1.json'))
  assert.match(verifyArchive(box.dataDir, stub), /is missing/)
  assert.equal(await box.pmo('validate'), 1)
})

test('check refuses an archive that rewrote a step, even when its hash was recomputed to match', async (t) => {
  const box = sandbox(); t.after(box.cleanup)
  await box.pmo('archive', '--workstream', '1')
  const archive = JSON.parse(box.archive('archive/1.json'))
  archive.steps[0].title = 'Done 1.1.1'; archive.steps[0].summary = 'quietly rewritten'
  const rewritten = archiveText({ workstream: '1', steps: archive.steps })
  box.write('packages/pmo/data/archive/1.json', rewritten)
  const plan = box.plan()
  for (const stub of stepsOf(plan).filter(isStub)) stub.archived.sha256 = sha256(rewritten)
  box.write(PLAN, `${JSON.stringify(plan, null, 2)}\n`)
  box.sh('add', '-A'); box.sh('commit', '-q', '-m', 'plan: archive')
  assert.equal(await box.pmo('archive', '--check'), 0, 'the hash matches, so verification alone is satisfied')
  const code = await box.pmo('check', '--base', 'main')
  assert.equal(code, 1, box.text())
  assert.match(box.text(), /step 1\.1\.1: the archived record differs from the step on the base/)
})

test('--show prints an archived step and says so when a step is not archived', async (t) => {
  const box = sandbox(); t.after(box.cleanup)
  await box.pmo('archive', '--workstream', '1')
  const lines = []
  const code = await run(['archive', '--show', '1.1.2'], { root: box.root, out: { log: (m) => lines.push(m), error: (m) => lines.push(m) } })
  assert.equal(code, 0)
  assert.equal(JSON.parse(lines.join('\n')).id, '1.1.2')
  const lines2 = []
  assert.equal(await run(['archive', '--show', '1.1.4'], { root: box.root, out: { log: (m) => lines2.push(m), error: (m) => lines2.push(m) } }), 1)
  assert.match(lines2.join(), /not archived/)
})

test('archive writes only on a plan branch; --dry-run writes nothing anywhere', async (t) => {
  const box = sandbox('step/1.1.4-open'); t.after(box.cleanup)
  const before = box.planText()
  assert.equal(await box.pmo('archive', '--workstream', '1'), 1)
  assert.match(box.text(), /plan\/<slug> branch/)
  assert.equal(box.planText(), before)
  assert.equal(await box.pmo('archive', '--workstream', '1', '--dry-run'), 0)
  assert.equal(box.planText(), before, 'a dry run changes nothing')
  assert.match(box.text(), /would move to archive\/1\.json/)
})

test('archiving again adds newly completed steps, keeps the earlier ones and updates every stub\'s hash', async (t) => {
  const box = sandbox(); t.after(box.cleanup)
  await box.pmo('archive', '--workstream', '1')
  const plan = box.plan(); Object.assign(stepsOf(plan)[3], { status: 'complete', evidence: ['packages/alpha/src/a.js'], completedAt: '2026-11-02' })
  delete stepsOf(plan)[3].effort
  writeFileSync(join(box.root, PLAN), `${JSON.stringify(plan, null, 2)}\n`)
  assert.equal(await box.pmo('archive', '--workstream', '1', '--commits', (() => { box.write('commits.json', '{"1.1.4":"deadbeef"}'); return join(box.root, 'commits.json') })()), 0, box.text())
  const after = stepsOf(box.plan())
  assert.ok(after.every(isStub))
  assert.equal(new Set(after.map((s) => s.archived.sha256)).size, 1, 'one archive, one hash')
  const records = JSON.parse(box.archive('archive/1.json')).steps
  assert.deepEqual(records.map((s) => s.id), ['1.1.1', '1.1.2', '1.1.3', '1.1.4'])
  assert.equal(records[3].evidenceCommit, 'deadbeef')
  assert.equal(records[0].evidenceCommit, undefined)
})

test('a complete step with no completedAt archives, keeps its record unchanged and validates', async (t) => {
  const box = sandbox(); t.after(box.cleanup)
  const plan = box.plan(); delete stepsOf(plan)[0].completedAt
  box.write(PLAN, `${JSON.stringify(plan, null, 2)}\n`)
  const before = box.plan()
  assert.equal(await box.pmo('archive', '--workstream', '1'), 0, box.text())
  const [first] = stepsOf(box.plan())
  assert.equal(isStub(first), true)
  assert.equal('completedAt' in first, false)
  assert.deepEqual(JSON.parse(box.archive('archive/1.json')).steps[0], stepsOf(before)[0], 'the record is the step, still undated')
  assert.equal(await box.pmo('archive', '--check'), 0)
  assert.match(box.text(), /archived 3 step\(s\)|verified/)
})

test('archiveWorkstream reports an unknown workstream and an empty one without changing the plan', () => {
  const text = `${JSON.stringify(fixturePlan(), null, 2)}\n`
  assert.deepEqual(archiveWorkstream({ planText: text, workstreamId: '9' }).problems, ['no workstream 9'])
  const only = JSON.parse(text); only.workstreams[0].epics[0].steps = [OPEN]
  const result = archiveWorkstream({ planText: JSON.stringify(only), workstreamId: '1' })
  assert.deepEqual(result.archived, []); assert.equal(result.text, JSON.stringify(only))
})
