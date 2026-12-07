import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  FINDINGS, OWNERS, RECORD_CLASSES, REGULATIONS, REVIEW_STEP, SEVERITIES,
  classesWithoutWindow, findingsBySeverity, findingsForStep, stepsCarryingFindings,
} from './review.js'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
// A completed step may be archived: the plan keeps a stub and the full record is in packages/pmo/data/archive.
const archivedStep = (stub) => {
  const archive = JSON.parse(readFileSync(`${ROOT}packages/pmo/data/${stub.archived.file}`, 'utf8'))
  return archive.steps.find((step) => step.id === stub.id) ?? stub
}
const planSteps = () => {
  const found = new Map()
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    if (typeof node.id === 'string' && /^\d+\.\d+\.\d+$/.test(node.id) && node.status) found.set(node.id, node.archived ? archivedStep(node) : node)
    Object.values(node).forEach(walk)
  }
  walk(JSON.parse(readFileSync(`${ROOT}packages/pmo/data/plan.json`, 'utf8')))
  return found
}

test('every finding has a severity, a regulation, an owner, a remedy and evidence', () => {
  assert.ok(FINDINGS.length >= 12)
  const ids = new Set()
  for (const item of FINDINGS) {
    assert.ok(!ids.has(item.id), `${item.id} is unique`)
    ids.add(item.id)
    assert.ok(SEVERITIES.includes(item.severity), item.id)
    assert.ok(REGULATIONS.includes(item.regulation), item.id)
    assert.ok(OWNERS.includes(item.owner), item.id)
    assert.ok(item.title && item.remedy, item.id)
    assert.ok(item.evidence.length > 0, item.id)
    assert.equal(item.status, 'open', item.id)
  }
})

test('every finding names a plan step, and each step exists in the plan', () => {
  const plan = planSteps()
  for (const item of FINDINGS) {
    assert.ok(item.planSteps.length > 0, `${item.id} has a plan step`)
    for (const step of item.planSteps) {
      assert.ok(plan.has(step), `${item.id}: step ${step} is in the plan`)
      assert.notEqual(step, REVIEW_STEP, `${item.id}: the review does not carry its own findings`)
    }
  }
})

test('the steps that carry findings are open, in progress, or complete with evidence, and a step lists the findings it resolves', () => {
  const plan = planSteps()
  for (const step of stepsCarryingFindings()) {
    const { status, evidence = [] } = plan.get(step)
    assert.ok(['roadmap', 'incomplete', 'complete'].includes(status), `${step} is ${status}`)
    if (status === 'complete') assert.ok(evidence.length > 0, `${step} is complete without evidence`)
  }
  assert.deepEqual(findingsForStep('3.5.3').map((item) => item.id), ['F-03', 'F-06', 'F-07', 'F-23'])
})

test('evidence points at files and lines that exist', () => {
  for (const item of FINDINGS) {
    for (const spec of item.evidence) {
      const [path, line] = spec.split(':')
      const file = `${ROOT}${path}`
      assert.ok(existsSync(file), `${item.id}: ${path} exists`)
      const lines = readFileSync(file, 'utf8').split('\n').length
      assert.ok(Number(line) >= 1 && Number(line) <= lines, `${item.id}: ${spec} is within the file`)
    }
  }
})

test('findings the review could not verify say so', () => {
  const unverified = FINDINGS.filter((item) => !item.verified).map((item) => item.id)
  assert.deepEqual(unverified, ['F-10', 'F-14', 'F-19', 'F-20'])
})

test('findings group by severity, most severe first', () => {
  const groups = findingsBySeverity()
  assert.deepEqual(groups.map((group) => group.severity), SEVERITIES.filter((severity) => FINDINGS.some((item) => item.severity === severity)))
  assert.equal(groups.reduce((sum, group) => sum + group.findings.length, 0), FINDINGS.length)
})

test('a retention window is stated for every record class, and says whether law or policy sets it', () => {
  const ids = new Set()
  for (const item of RECORD_CLASSES) {
    assert.ok(!ids.has(item.id), `${item.id} is unique`)
    ids.add(item.id)
    assert.ok(item.recommended.window, item.id)
    assert.ok(['law', 'policy'].includes(item.basis), item.id)
    assert.ok(item.rule && item.decidedBy, item.id)
    assert.ok(OWNERS.includes(item.decidedBy), item.id)
    if (item.basis === 'law') assert.match(item.rule, /FERPA|HIPAA|CFR/, `${item.id} cites the rule`)
  }
  for (const needed of ['proposals.terminal', 'audit', 'events', 'consent', 'disclosure.log', 'health', 'aid', 'education', 'directory', 'uploads', 'sessions', 'handoffs', 'browser']) {
    assert.ok(ids.has(needed), `${needed} has a window`)
  }
})

test('the classes that store data today with no window are listed, and the retention finding covers them', () => {
  const gaps = classesWithoutWindow()
  assert.ok(['proposals.open', 'aid', 'health', 'education', 'directory', 'handoffs', 'browser'].every((id) => gaps.includes(id)))
  assert.ok(findingsForStep('3.5.5').some((item) => item.id === 'F-12'))
})
