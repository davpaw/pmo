import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { onboardingFor, buildBrief, guardrailsFor, preflightChecks, renderBriefMarkdown, semverAtLeast } from './briefing.js'
import { classifyBranch } from './isolation.js'
import { indexPlan } from './plan.js'

const load = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), 'utf8'))
const plan = load('plan.json')
const catalog = load('catalog.generated.json')
const project = load('project.json')
const guardrails = load('guardrails.json')
const index = indexPlan(plan)

// Briefs are tested against a fixed plan so they hold whatever the real plan says.
const fixtureStep = (id, overrides = {}) => ({
  id,
  title: `Fixture ${id}`,
  summary: 'Fixture step.',
  status: 'incomplete',
  modules: ['root-app', 'shared-ui'],
  scope: { crossModuleReason: 'Fixture crosses modules.' },
  effort: { size: 'S' },
  risk: { level: 'low', notes: 'Fixture.' },
  value: { score: 3, why: 'Fixture.' },
  env: { ports: [5170] },
  tasks: ['Do the fixture work'],
  questions: [{ id: 'order', ask: 'Which first?', why: 'Fixture.', default: 'The smallest.', blocking: false }],
  acceptance: ['The fixture passes'],
  ...overrides
})
const fixturePlan = {
  workstreams: [{
    id: '9', title: 'Fixture workstream', epics: [{
      id: '9.1', title: 'Fixture epic', steps: [
        fixtureStep('9.1.1', { status: 'complete', evidence: ['package.json'], completedAt: '2026-01-01' }),
        fixtureStep('9.1.2', { dependsOn: ['9.1.1'] }),
        fixtureStep('9.1.3', { questions: [{ id: 'which', ask: 'Which store?', why: 'Fixture.', blocking: true }] }),
        fixtureStep('9.1.4', { dependsOn: ['9.1.2'] })
      ]
    }]
  }]
}
const fixtureIndex = indexPlan(fixturePlan)
const brief = (id, facts) => buildBrief({ index: fixtureIndex, id, catalog, project, guardrails, facts })

test('a brief carries everything an agent needs before starting', () => {
  const b = brief('9.1.2')
  assert.equal(b.ok, true)
  assert.equal(b.status, 'incomplete')
  assert.ok(b.metrics.effort && b.metrics.risk && b.metrics.value, 'decision data')
  assert.ok(b.git.commands.some((c) => c.startsWith('git switch -c step/9.1.2-')))
  assert.equal(classifyBranch(b.git.branch, project).stepId, '9.1.2', 'branch name satisfies the branching rule')
  assert.ok(b.scope.allow.includes('src/*.js'), 'virtual root-app module owns src/*.js')
  assert.ok(b.scope.allow.includes('packages/shared-ui/**'))
  assert.ok(b.acceptance.length > 0 && b.tasks.length > 0)
  assert.ok(b.guardrails.length > 0)
  assert.ok(b.verification.some((v) => v.command === project.tests.root))
  assert.ok(b.env.ports.includes(5170))
})

test('blocking questions are separated from defaulted ones', () => {
  const b = brief('9.1.3')
  assert.ok(b.questions.some((q) => q.blocking))
  const text = renderBriefMarkdown(b)
  assert.match(text, /Blocking \(ask now, in one message\)/)
  const defaulted = brief('9.1.2')
  assert.equal(defaulted.questions.filter((q) => q.blocking).length, 0)
  assert.match(renderBriefMarkdown(defaulted), /No blocking questions/)
  assert.match(renderBriefMarkdown(defaulted), /default:/)
})

test('a blocked step reports why it cannot start', () => {
  const b = brief('9.1.4')
  assert.equal(b.canStart.ok, false)
  assert.match(b.canStart.reasons.join(' '), /waiting on 9\.1\.2/)
})

test('a complete or unknown step has no start path', () => {
  assert.equal(brief('9.1.1').canStart.ok, false)
  assert.equal(brief('9.9.9').ok, false)
})

test('live facts add blocking and warning checks', () => {
  const facts = { git: { clean: false, claims: ['step/9.1.2-other'], behind: 2 }, env: { node: '18.0.0', nodeModules: false, portsInUse: [5170] } }
  const b = brief('9.1.2', facts)
  const failing = b.preflight.filter((c) => !c.ok)
  assert.deepEqual(failing.map((c) => c.id).sort(), ['base-current', 'dependencies', 'node', 'not-claimed', 'ports', 'tree-clean'])
  assert.equal(b.canStart.ok, false)
  const warnOnly = preflightChecks({ step: { status: 'incomplete' }, ready: { blockers: [], unknown: [] }, project, facts: { env: { node: '24.0.0', nodeModules: true, portsInUse: [5170] } }, ports: [5170] })
  assert.equal(warnOnly.filter((c) => !c.ok && c.severity === 'block').length, 0)
})

test('guardrails are selected by module, kind and tag', () => {
  const all = guardrailsFor(guardrails, [{ id: 'x', kind: 'shared' }], [])
  assert.ok(all.every((g) => g.appliesTo.includes('all') || g.appliesTo.some((a) => a.startsWith('kind:') || a.startsWith('module:') || a.startsWith('tag:'))))
  const privacy = guardrailsFor(guardrails, [{ id: 'x', kind: 'shared' }], ['privacy'])
  assert.ok(privacy.length >= all.length)
})

test('semver comparison used by the Node check', () => {
  assert.equal(semverAtLeast('24.16.0', '20.19.0'), true)
  assert.equal(semverAtLeast('20.18.9', '20.19.0'), false)
  assert.equal(semverAtLeast('20.19.0', '20.19.0'), true)
})

test('the host requires Node 24: preflight rejects 23.x and accepts 24.0.0 and later', () => {
  assert.equal(project.node.min, '24.0.0')
  const nodeCheck = (node) => preflightChecks({ step: { status: 'roadmap' }, ready: { blockers: [], unknown: [] }, project, facts: { env: { node, nodeModules: true, portsInUse: [] } }, ports: [] }).find((c) => c.id === 'node')
  for (const old of ['20.19.0', '22.13.0', '23.11.1']) {
    assert.equal(nodeCheck(old).ok, false, old)
    assert.equal(nodeCheck(old).severity, 'block', old)
  }
  for (const current of ['24.0.0', '24.16.0', '26.1.0']) assert.equal(nodeCheck(current).ok, true, current)
  assert.equal(brief('9.1.2').env.node, '>=24.0.0', 'the brief tells agents the minimum')
})

test('the brief prints the onboarding impact and, for config or data, the two modules to include', () => {
  const onboardingPlan = { workstreams: [{ id: '9', title: 'W', epics: [{ id: '9.1', title: 'E', steps: [
    fixtureStep('9.1.1', { onboarding: 'none' }),
    fixtureStep('9.1.2', { onboarding: 'config' }),
    fixtureStep('9.1.3', { onboarding: 'data', modules: ['setup-orchestrator', 'customer-onboarding'], scope: { crossModuleReason: 'x' } }),
    fixtureStep('9.1.4', { onboarding: 'config', scope: { crossModuleReason: 'x', onboardingReason: 'Covered by step 4.4.8.' } }),
  ] }] }] }
  const of = (id) => buildBrief({ index: indexPlan(onboardingPlan), id, catalog, project, guardrails })

  assert.deepEqual(of('9.1.1').onboarding, { impact: 'none', modules: [], missing: [], reason: null })
  assert.deepEqual(of('9.1.2').onboarding.modules, ['setup-orchestrator', 'customer-onboarding'])
  assert.deepEqual(of('9.1.2').onboarding.missing, ['setup-orchestrator', 'customer-onboarding'])
  assert.deepEqual(of('9.1.3').onboarding.missing, [])
  assert.equal(of('9.1.4').onboarding.reason, 'Covered by step 4.4.8.')

  assert.match(renderBriefMarkdown(of('9.1.1')), /## Onboarding impact\n- Impact: none\n/)
  const text = renderBriefMarkdown(of('9.1.2'))
  assert.match(text, /- Impact: config/)
  assert.match(text, /Include setup-orchestrator and customer-onboarding in this step/)
  assert.match(renderBriefMarkdown(of('9.1.4')), /- Reason: Covered by step 4\.4\.8\./)
})

test('every open step can be briefed without error', () => {
  for (const [id, entry] of index.steps) {
    if (entry.step.status === 'complete') continue
    const b = buildBrief({ index, id, catalog, project, guardrails })
    assert.equal(b.ok, true, id)
    assert.ok(renderBriefMarkdown(b).includes(`# Step ${id}:`), id)
  }
})

test('a brief lists the recorded gaps of the modules the step touches, with the step or the reason for each', () => {
  const moduleGaps = [
    { moduleId: 'alpha', packageDir: 'root-app', gaps: [{ text: 'Planned thing.', step: '9.9.9' }, { text: 'Left alone.', outOfScope: { reason: 'Not wanted.', owner: 'product owner' } }] },
    { moduleId: 'beta', packageDir: 'elsewhere', gaps: [{ text: 'Not shown.', step: '1.1.1' }] },
  ]
  const b = buildBrief({ index: fixtureIndex, id: '9.1.2', catalog, project, guardrails, moduleGaps })
  assert.deepEqual(b.openGaps.map((item) => item.moduleId), ['alpha'])
  const text = renderBriefMarkdown(b)
  assert.match(text, /## Open gaps in these modules/)
  assert.match(text, /Planned thing\. -> step 9\.9\.9/)
  assert.match(text, /Left alone\. -> out of scope \(product owner: Not wanted\.\)/)
  assert.doesNotMatch(text, /Not shown/)
  assert.doesNotMatch(renderBriefMarkdown(brief('9.1.2')), /Open gaps/)
})

test('static briefs never assert machine eligibility and accepted onboarding coverage is honored', () => {
  const b = brief('9.1.3')
  if (b.prerequisites.every((p) => p.done)) assert.equal(b.canStart.ok, null)
  const { missing, reason } = onboardingFor({ onboarding: 'config', modules: ['alpha'], scope: { onboardingReason: 'Existing setup adapter owns these settings.' } })
  assert.deepEqual(missing, [])
  assert.match(reason, /Existing setup/)
})

test('fresh machine facts cannot bypass unmerged canonical prerequisites', () => {
  const facts = { git: { clean: true, claims: [], behind: 0, canonical: { ok: false, detail: 'Canonical prerequisites are incomplete: 6.1.20' } }, env: { node: '24.0.0', nodeModules: true, missingKeys: [], portsInUse: [] } }
  const b = brief('9.1.2', facts)
  assert.equal(b.canStart.ok, false)
  assert.equal(b.canStart.state, 'blocked')
  assert.match(b.canStart.reasons.join(' '), /Canonical prerequisites/)
})


test('required credentials fail preflight when their references are missing', () => {
  const checks = preflightChecks({ step: { status: 'roadmap', env: { required: ['TEST_CREDENTIAL'] } }, ready: { blockers: [], unknown: [] }, project, facts: { env: { node: '24.0.0', nodeModules: true, missingKeys: ['TEST_CREDENTIAL'], portsInUse: [] } } })
  assert.equal(checks.find((check) => check.id === 'required-keys').ok, false)
  assert.equal(checks.find((check) => check.id === 'required-keys').severity, 'block')
})

test('a brief names the serial group and the branch that holds it, and blocks the start', () => {
  const serialPlan = { workstreams: [{ id: '9', title: 'Fixture workstream', epics: [{ id: '9.1', title: 'Fixture epic', steps: [
    fixtureStep('9.1.1', { serial: 'kernel-css' }),
    fixtureStep('9.1.2', { serial: 'kernel-css' }),
    fixtureStep('9.1.3'),
  ] }] }] }
  const make = (claims) => (id) => buildBrief({ index: indexPlan(serialPlan, { claims }), id, catalog, project, guardrails })
  const held = make({ '9.1.1': ['step/9.1.1-a'] })
  const blocked = held('9.1.2')
  assert.deepEqual(blocked.serial.holders.map((h) => h.id), ['9.1.1'])
  assert.equal(blocked.canStart.ok, false)
  assert.ok(blocked.canStart.reasons.some((r) => /serial group kernel-css is held by 9\.1\.1 \(step\/9\.1\.1-a\)/.test(r)))
  assert.match(renderBriefMarkdown(blocked), /## Serial group: kernel-css[\s\S]*held by 9\.1\.1 Fixture 9\.1\.1 on step\/9\.1\.1-a/)
  assert.notEqual(held('9.1.1').canStart.ok, false, 'the claimed step is not blocked by its own group')
  assert.equal(held('9.1.1').preflight.find((c) => c.id === 'serial-group').ok, true)
  assert.equal(held('9.1.3').serial, null)
  assert.equal(held('9.1.3').preflight.some((c) => c.id === 'serial-group'), false)
  assert.equal(make({})('9.1.2').preflight.find((c) => c.id === 'serial-group').ok, true, 'a group nobody holds blocks nothing')
})
