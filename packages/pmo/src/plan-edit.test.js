import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { STEP_TEMPLATE, insertStep, nextStepId, prepareStep, renderStep } from './plan-edit.js'
import { validatePlan } from './schema.js'

const PLAN_TEXT = readFileSync(fileURLToPath(new URL('../data/plan.json', import.meta.url)), 'utf8')
const plan = JSON.parse(PLAN_TEXT)
const MODULES = ['pmo', 'schedule-optimizer', 'pilot-scheduler']

const draft = (overrides = {}) => ({
  title: 'A new step',
  summary: 'What it does.',
  modules: ['pmo'],
  effort: { size: 'S' },
  risk: { level: 'low', notes: 'Nothing shared changes.' },
  value: { score: 3, why: 'It is wanted.' },
  acceptance: ['It works'],
  ...overrides,
})

const allSteps = (p) => p.workstreams.flatMap((ws) => ws.epics.flatMap((epic) => epic.steps))
const epicSteps = (p, id) => p.workstreams.flatMap((ws) => ws.epics).find((epic) => epic.id === id).steps

test('the next id follows the highest in the epic', () => {
  const highest = Math.max(...epicSteps(plan, '4.4').map((s) => Number(s.id.split('.')[2])))
  assert.equal(nextStepId(plan, '4.4'), `4.4.${highest + 1}`)
  assert.equal(nextStepId(plan, '9.9'), null)
})

test('a valid draft gets the next id and is added as roadmap', () => {
  const { step, problems } = prepareStep(plan, '6.1', draft(), { moduleIds: MODULES })
  assert.deepEqual(problems, [])
  assert.equal(step.id, nextStepId(plan, '6.1'))
  assert.equal(step.status, 'roadmap')
})

test('empty optional lists are not written', () => {
  const { step } = prepareStep(plan, '6.1', draft({ dependsOn: [], tags: [], questions: [] }), { moduleIds: MODULES })
  for (const key of ['dependsOn', 'tags', 'questions']) assert.equal(key in step, false)
})

test('every problem in a bad draft is reported', () => {
  const { step, problems } = prepareStep(plan, '6.1', { title: 'No more than this' }, { moduleIds: MODULES })
  assert.equal(step, null)
  const text = problems.join('\n')
  for (const part of ['summary is required', 'modules is required', 'effort.size', 'risk needs', 'value needs', 'acceptance']) assert.match(text, new RegExp(part))
})

test('the template fails validation until it is filled in', () => {
  assert.equal(prepareStep(plan, '6.1', structuredClone(STEP_TEMPLATE), { moduleIds: MODULES }).step, null)
})

test('a draft cannot be complete, carry completion fields, or take another epic\'s or a used id', () => {
  const refuse = (overrides, pattern) => {
    const { step, problems } = prepareStep(plan, '6.1', draft(overrides), { moduleIds: MODULES })
    assert.equal(step, null)
    assert.match(problems.join('\n'), pattern)
  }
  refuse({ status: 'complete' }, /added as roadmap/)
  refuse({ evidence: ['packages/pmo/src/cli.js'] }, /evidence is set when a step is completed/)
  refuse({ completedAt: '2026-10-22' }, /completedAt is set/)
  refuse({ id: '4.4.1' }, /does not belong to epic 6\.1/)
  refuse({ id: '6.1.1' }, /already used/)
})

test('an unknown epic or module and a dependency on a missing step are refused', () => {
  assert.match(prepareStep(plan, '9.9', draft()).problems[0], /epic 9\.9 is not in the plan/)
  assert.match(prepareStep(plan, '6.1', draft({ modules: ['nope'] }), { moduleIds: MODULES }).problems.join(), /unknown module "nope"/)
  assert.match(prepareStep(plan, '6.1', draft({ dependsOn: ['9.9.9'] }), { moduleIds: MODULES }).problems.join(), /unknown step 9\.9\.9/)
})

test('problems the plan already had are not blamed on the new step', () => {
  const broken = structuredClone(plan)
  allSteps(broken).find((s) => s.status === 'roadmap').acceptance = []
  const { step, problems } = prepareStep(broken, '6.1', draft(), { moduleIds: MODULES })
  assert.deepEqual(problems, [])
  assert.ok(step)
})

test('insertion adds only the new step to the real plan file, and the plan stays valid', () => {
  const { step } = prepareStep(plan, '6.1', draft({ dependsOn: ['6.1.1'], tags: ['pmo'] }), { moduleIds: MODULES })
  const next = insertStep(PLAN_TEXT, '6.1', step)
  const parsed = JSON.parse(next)
  assert.equal(allSteps(parsed).length, allSteps(plan).length + 1)
  assert.deepEqual(epicSteps(parsed, '6.1').at(-1), step)
  assert.deepEqual(validatePlan(parsed, { moduleIds: MODULES }).filter((p) => p.includes(step.id)), [])
  // Everything before the end of the epic's steps is byte-for-byte what it was.
  const at = PLAN_TEXT.indexOf('"id": "6.1.11"')
  assert.equal(next.slice(0, at), PLAN_TEXT.slice(0, at))
  // And the rest of the file after the epic is untouched.
  const tail = PLAN_TEXT.slice(PLAN_TEXT.indexOf('"id": "6.2"'))
  assert.ok(next.endsWith(tail))
})

test('the inserted text uses the layout of the file around it', () => {
  const { step } = prepareStep(plan, '6.1', draft({ dependsOn: ['6.1.1'] }), { moduleIds: MODULES })
  const lines = renderStep(step, '            ').split('\n')
  assert.equal(lines[0], '            {')
  assert.match(lines[1], /^ {14}"id": "6\.1\.\d+", "title": "A new step", "summary": "What it does\."/)
  assert.match(lines[2], /^ {14}"status": "roadmap", "modules": \["pmo"\], "dependsOn": \["6\.1\.1"\]/)
  assert.ok(lines.some((l) => l === '              "effort": { "size": "S" },'))
  assert.equal(lines.at(-2).startsWith('              "acceptance": ["It works"]'), true)
  assert.equal(lines.at(-1), '            }')
})

test('insertion works for a file written with plain two-space indentation', () => {
  const small = { version: 1, workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E', summary: 's', steps: [
    { id: '1.1.1', title: 'Done', summary: 's', status: 'complete', modules: ['alpha'], evidence: ['a'] },
  ] }] }] }
  const text = `${JSON.stringify(small, null, 2)}\n`
  const { step, problems } = prepareStep(small, '1.1', draft({ modules: ['alpha'] }), { moduleIds: ['alpha'], pathExists: () => true })
  assert.deepEqual(problems, [])
  const parsed = JSON.parse(insertStep(text, '1.1', step))
  assert.deepEqual(parsed.workstreams[0].epics[0].steps.map((s) => s.id), ['1.1.1', '1.1.2'])
})

test('insertion into an epic that is not in the file throws and returns nothing', () => {
  assert.throws(() => insertStep(PLAN_TEXT, '9.9', { id: '9.9.1' }), /epic 9\.9 not found/)
})

test('brackets and quotes inside strings do not confuse the insertion point', () => {
  const tricky = { version: 1, workstreams: [{ id: '1', title: 'W', summary: 's', epics: [{ id: '1.1', title: 'E ] [ "x"', summary: 's', steps: [
    { id: '1.1.1', title: 'a ] b [ "c" \\', summary: 'ends with ]', status: 'complete', modules: ['alpha'], evidence: ['a'] },
  ] }] }] }
  const { step } = prepareStep(tricky, '1.1', draft({ modules: ['alpha'], title: 'Has ] and [ and "quotes"' }), { moduleIds: ['alpha'], pathExists: () => true })
  const parsed = JSON.parse(insertStep(JSON.stringify(tricky, null, 2), '1.1', step))
  assert.equal(parsed.workstreams[0].epics[0].steps.length, 2)
  assert.equal(parsed.workstreams[0].epics[0].steps[1].title, 'Has ] and [ and "quotes"')
})
