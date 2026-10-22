import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { run } from '../cli.js'
import { git } from './git.js'

const DATA = fileURLToPath(new URL('../../data/', import.meta.url))
const PLAN = 'packages/pmo/data/plan.json'

const fixturePlan = () => ({
  version: 1,
  workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [
    { id: '1.1.1', title: 'Done', summary: 's', status: 'complete', modules: ['alpha'], evidence: ['packages/alpha/src/a.js'] },
  ] }] }],
})

const newStep = (overrides = {}) => ({
  title: 'Added by the command', summary: 's', modules: ['alpha'],
  effort: { size: 'S' }, risk: { level: 'low', notes: 'n' }, value: { score: 3, why: 'w' }, acceptance: ['a'], ...overrides,
})

const sandbox = () => {
  const root = mkdtempSync(join(tmpdir(), 'pmo-plan-'))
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
  write(PLAN, `${JSON.stringify(fixturePlan(), null, 2)}\n`)
  write('packages/pmo/data/catalog.generated.json', JSON.stringify({ modules: [], capabilities: [], agents: [] }))
  write('packages/alpha/package.json', '{"name":"@highered/alpha"}')
  write('packages/alpha/src/a.js', 'export const a = 1\n')
  sh('add', '-A')
  sh('commit', '-q', '-m', 'init')
  const lines = []
  const errors = []
  const out = { log: (m) => lines.push(String(m)), error: (m) => errors.push(String(m)) }
  return {
    root, sh, write, lines, errors,
    pmo: (...argv) => run(argv, { root, out }),
    plan: () => JSON.parse(readFileSync(join(root, PLAN), 'utf8')),
    text: () => [...lines, ...errors].join('\n'),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

const ids = (plan) => plan.workstreams[0].epics[0].steps.map((s) => s.id)

test('template prints a skeleton that parses, with the allowed values beside it', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('plan', 'template'), 0)
  const skeleton = JSON.parse(s.lines.join('\n'))
  assert.deepEqual(Object.keys(skeleton).slice(0, 3), ['title', 'summary', 'kind'])
  assert.match(s.errors.join('\n'), /effort\.size: XS \| S \| M \| L \| XL/)
})

test('add refuses off a plan branch, and nothing is written', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  const before = readFileSync(join(s.root, PLAN), 'utf8')
  assert.equal(await s.pmo('plan', 'add', '--epic', '1.1', '--json', JSON.stringify(newStep())), 1)
  assert.match(s.text(), /runs on a plan\/<slug> branch/)
  assert.equal(readFileSync(join(s.root, PLAN), 'utf8'), before)
})

test('dry run checks a step on any branch without writing', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  const before = readFileSync(join(s.root, PLAN), 'utf8')
  assert.equal(await s.pmo('plan', 'add', '--epic', '1.1', '--json', JSON.stringify(newStep()), '--dry-run'), 0)
  assert.match(s.text(), /1\.1\.2 would be added/)
  assert.equal(readFileSync(join(s.root, PLAN), 'utf8'), before)
})

test('add on a plan branch inserts the step with the next id and leaves the rest alone', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  s.sh('switch', '-q', '-c', 'plan/more')
  assert.equal(await s.pmo('plan', 'add', '--epic', '1.1', '--json', JSON.stringify(newStep())), 0)
  assert.match(s.text(), /added 1\.1\.2: Added by the command/)
  const plan = s.plan()
  assert.deepEqual(ids(plan), ['1.1.1', '1.1.2'])
  assert.equal(plan.workstreams[0].epics[0].steps[1].status, 'roadmap')
  assert.deepEqual(plan.workstreams[0].epics[0].steps[0], fixturePlan().workstreams[0].epics[0].steps[0])
})

test('the epic can come from the step id, and the step can be read from a file', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  s.sh('switch', '-q', '-c', 'plan/more')
  const file = join(s.root, 'step.json')
  writeFileSync(file, JSON.stringify(newStep({ id: '1.1.5' })))
  assert.equal(await s.pmo('plan', 'add', '--file', file), 0)
  assert.deepEqual(ids(s.plan()), ['1.1.1', '1.1.5'])
})

test('a step that fails the schema lists every problem and writes nothing', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  s.sh('switch', '-q', '-c', 'plan/more')
  const before = readFileSync(join(s.root, PLAN), 'utf8')
  assert.equal(await s.pmo('plan', 'add', '--epic', '1.1', '--json', JSON.stringify({ title: 'Only a title', modules: ['nope'] })), 1)
  const text = s.text()
  for (const part of ['summary is required', 'unknown module "nope"', 'effort.size', 'acceptance', 'Nothing was written']) assert.match(text, new RegExp(part))
  assert.equal(readFileSync(join(s.root, PLAN), 'utf8'), before)
})

test('add needs exactly one source, valid JSON and a known epic', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  s.sh('switch', '-q', '-c', 'plan/more')
  assert.equal(await s.pmo('plan', 'add', '--epic', '1.1'), 1)
  assert.match(s.text(), /--file <step\.json> or --json/)
  assert.equal(await s.pmo('plan', 'add', '--epic', '1.1', '--json', '{not json'), 1)
  assert.match(s.text(), /not valid JSON/)
  assert.equal(await s.pmo('plan', 'add', '--epic', '7.7', '--json', JSON.stringify(newStep())), 1)
  assert.match(s.text(), /epic 7\.7 is not in the plan/)
  assert.equal(await s.pmo('plan', 'add', '--json', JSON.stringify(newStep())), 1)
  assert.match(s.text(), /name the epic/)
})

test('an unknown plan subcommand prints usage and fails', async (t) => {
  const s = sandbox()
  t.after(s.cleanup)
  assert.equal(await s.pmo('plan', 'remove'), 1)
  assert.match(s.text(), /usage: pmo plan/)
})
