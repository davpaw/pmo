import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { toHtml } from '@highered/shared-ui'
import { indexPlan } from './plan.js'
import { DEFAULT_UI, NAV, answersNeeded, launcherLink, parseRoute, renderRoute } from './views.js'
import { resolvePlanRenames } from './renames.js'

// Normalize literals already present in fixture prose; keep the rendered-output detector strict.
const fixtureText = (text) => text.replaceAll('[object Object]', 'an object placeholder').replaceAll('undefined', 'a missing-value literal')
const load = (name) => JSON.parse(fixtureText(readFileSync(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), 'utf8')))
const plan = resolvePlanRenames(load('plan.json'), load('project.json').moduleRenames)
const ctx = { plan, index: indexPlan(plan), catalog: load('catalog.generated.json'), guardrails: load('guardrails.json'), project: load('project.json'), live: null }
const render = (hash, c = ctx, ui = DEFAULT_UI()) => toHtml(renderRoute(parseRoute(hash), c, ui))
const leaks = (out) => out.includes('[object Object]') || /undefined/.test(out.replace(/chip chip-warn">undefined/g, ''))

test('fixture source examples cannot masquerade as renderer leaks', () => {
  const source = JSON.stringify({ summary: "The expression undefined !== 'PENDING' is valid JavaScript; [object Object] is a documented sentinel." })
  const normalized = JSON.parse(fixtureText(source))
  assert.equal(leaks(`<p>${normalized.summary}</p>`), false)
  for (const output of ['<p>undefined</p>', '<p>Hello undefined</p>', '<input value="undefined">', '<p>[object Object]</p>']) assert.equal(leaks(output), true, output)
  assert.equal(leaks('<span class="chip chip-warn">undefined</span>'), false, 'retain the existing explicit unknown-chip exemption')
  assert.equal(leaks(`<p>${normalized.summary}</p><input value="undefined">`), true, 'fixture normalization must not hide a placeholder introduced during rendering')
})

test('every section renders without leaking object placeholders', () => {
  for (const [key] of NAV) {
    const out = render(`#/${key}`)
    assert.ok(out.length > 200, key)
    assert.ok(!leaks(out), `${key} leaked a placeholder`)
  }
})

test('every step and every module has a detail page', () => {
  for (const id of ctx.index.steps.keys()) assert.ok(!leaks(render(`#/steps/${id}`)), id)
  for (const m of ctx.catalog.modules) assert.ok(render(`#/modules/${m.id}`).includes(m.title), m.id)
})

test('an open step shows its brief; unknown routes degrade gracefully', () => {
  // The first step still open, so the test does not go stale as steps complete.
  const open = [...ctx.index.steps.values()].find(({ step }) => step.status !== 'complete')
  assert.ok(open, 'the plan has an open step')
  const out = render(`#/steps/${open.id}`)
  assert.match(out, /Agent brief/)
  assert.match(out, new RegExp(`implement step ${open.id.replaceAll('.', '\\.')}`))
  assert.match(render('#/steps/9.9.9'), /Unknown step/)
  assert.match(render('#/modules/nope'), /Unknown module/)
  assert.ok(render('#/nonsense').includes('Steps complete'), 'falls back to the overview')
})

test('data values are escaped, not interpreted', () => {
  const hostile = structuredClone(plan)
  hostile.workstreams[0].epics[0].steps[0].title = '<img src=x onerror=alert(1)>'
  const hostileCtx = { ...ctx, plan: hostile, index: indexPlan(hostile) }
  const ui = DEFAULT_UI(); ui.roadmap.status = 'complete'
  const out = render('#/roadmap', hostileCtx, ui)
  assert.ok(!out.includes('<img src=x'))
  assert.ok(out.includes('&lt;img src=x'))
})

test('filters narrow the lists', () => {
  const ui = DEFAULT_UI()
  ui.decisions.status = 'roadmap'
  ui.capabilities.module = 'admissions'
  assert.ok(!render('#/decisions', ctx, ui).includes('Protect main on GitHub'), 'incomplete step hidden by the roadmap filter')
  const caps = render('#/capabilities', ctx, ui)
  assert.ok(caps.includes('highered.admissions.'))
  assert.ok(!caps.includes('highered.academics.'))

  const withAdmissions = [...ctx.index.steps.values()].find(({ step }) => step.status === 'roadmap' && (step.modules || []).includes('admissions'))
  const withoutAdmissions = [...ctx.index.steps.values()].find(({ step }) => step.status === 'roadmap' && !(step.modules || []).includes('admissions'))
  assert.ok(withAdmissions && withoutAdmissions, 'fixture must contain admissions and non-admissions steps')
  ui.roadmap.module = 'admissions'
  const roadmap = render('#/roadmap', ctx, ui)
  assert.doesNotMatch(roadmap, /Jump to module:/)
  assert.doesNotMatch(roadmap, /class="muted roadmap-jump"/)
  assert.match(roadmap, new RegExp(`href="#/steps/${withAdmissions.id.replaceAll('.', '\\.')}`))
  assert.doesNotMatch(roadmap, new RegExp(`href="#/steps/${withoutAdmissions.id.replaceAll('.', '\\.')}`))
})

test('roadmap filters support workstream narrowing and omit incomplete/incoming status options', () => {
  const ui = DEFAULT_UI()
  ui.roadmap.workstream = '8'
  const scoped = render('#/roadmap', ctx, ui)
  assert.match(scoped, /<h2>8\. UI development<\/h2>/)
  assert.doesNotMatch(scoped, /<h2>1\. Control plane<\/h2>/)
  assert.doesNotMatch(scoped, /option value="incomplete"/)
  assert.doesNotMatch(scoped, />Incomplete</)
  assert.doesNotMatch(scoped, />Incoming</)
})

test('live git data appears when provided', () => {
  const live = { generatedAt: 'now', branch: 'main', head: 'abc1234', clean: true, totalCommits: 1, branches: [{ name: 'step/2.3.1-x', kind: 'step', stepId: '2.3.1', active: true }], modules: {}, referencedBy: {} }
  const out = render('#/git', { ...ctx, live })
  assert.match(out, /abc1234/)
  assert.match(out, /step\/2\.3\.1-x/)
  assert.match(render('#/git'), /No repository snapshot/)
})

test('the launcher link and its port appear only when the PMO is open on this machine', () => {
  for (const hostname of ['localhost', '127.0.0.1', '::1', '[::1]', 'LOCALHOST']) {
    assert.deepEqual(launcherLink({ hostname, project: ctx.project }), { href: 'http://localhost:5198/', port: 5198 }, hostname)
    const out = render('#/modules', { ...ctx, hostname })
    assert.match(out, /module launcher/)
    assert.match(out, /localhost:5198/)
  }
  for (const hostname of ['pmo.vercel.app', 'highered.example.edu', '192.168.1.5', '127.0.0.1.evil.com', 'localhost.evil.com', '', undefined, null]) {
    assert.equal(launcherLink({ hostname, project: ctx.project }), null, String(hostname))
    const out = render('#/modules', { ...ctx, hostname })
    assert.doesNotMatch(out, /module launcher|5198/)
  }
  assert.equal(launcherLink({ hostname: 'localhost', project: { ports: {} } }), null)
  assert.doesNotMatch(render('#/modules'), /module launcher|5198/, 'no hostname, no link')
})

// The first open step that satisfies a rule, so these tests hold whatever the plan says about any one step.
const firstOpen = (rule) => [...ctx.index.steps.values()].find(({ step }) => step.status !== 'complete' && rule(step))

test('UI briefs retain module gaps and frozen paths after every real pilot step completes', () => {
  // The host's last pilot step may be complete. Supply the open brief under test
  // explicitly, without reopening a real step or relying on another backlog item.
  const plan = structuredClone(ctx.plan)
  for (const workstream of plan.workstreams) for (const epic of workstream.epics) for (const step of epic.steps) {
    if (step.modules?.includes('ui-prototype')) step.status = 'complete'
  }
  const id = '99.1.1'
  const fixture = {
    id, title: 'Host pilot brief fixture', status: 'roadmap', kind: 'build',
    modules: ['ui-prototype'], onboarding: 'config',
    scope: { onboardingReason: 'Existing host setup covers this fixture configuration.' },
    effort: { size: 'XS' }, risk: { level: 'low' }, value: { score: 1, why: 'Fixture' },
    acceptance: ['The host brief preserves its scope explanations.'],
  }
  plan.workstreams.push({ id: '99', title: 'Host fixture', epics: [{ id: '99.1', title: 'Host fixture', steps: [fixture] }] })
  const catalog = structuredClone(ctx.catalog)
  const pilot = catalog.modules.find(module => module.id === 'ui-prototype')
  assert.ok(pilot, 'the host declares its frozen pilot module')
  pilot.gateway = { ...pilot.gateway, domainId: 'host-pilot-fixture' }
  pilot.design = { ...pilot.design, gapRecords: [{ text: 'Fixture gap for the brief.', step: id }] }
  const fixtureCtx = { ...ctx, plan, index: indexPlan(plan), catalog }
  assert.deepEqual([...fixtureCtx.index.steps.values()].filter(({ step }) => step.status !== 'complete' && step.modules?.includes('ui-prototype')).map(item => item.id), [id])
  const owned = render(`#/steps/${id}`, fixtureCtx)
  const brief = owned.split('id="brief-text"')[1]
  assert.ok(brief)
  const forbidden = brief.split('You may not change:')[1]?.split('## Tasks')[0] ?? ''
  assert.ok(!forbidden.includes('packages/ui-prototype/**'))
  assert.match(owned, /Reason:/)
  assert.ok(!owned.includes('Not in this step&#39;s modules'))
  assert.match(owned, /Open gaps in these modules/i)
  assert.match(owned, /Fixture gap for the brief/)
  // A negative control keeps the ownership assertion meaningful.
  const unownedPlan = structuredClone(plan)
  unownedPlan.workstreams.at(-1).epics[0].steps[0].modules = ['pmo']
  const unowned = render(`#/steps/${id}`, { ...fixtureCtx, plan: unownedPlan, index: indexPlan(unownedPlan) })
  assert.match(unowned.split('You may not change:')[1] ?? '', /packages\/ui-prototype\/\*\*/)
  assert.match(render('#/steps/%ZZ'), /invalid URL encoding/)
})

test('beta filters show only the selected scope and the readiness page keeps the nine criteria visible', () => {
  const ui = DEFAULT_UI()
  ui.capabilities.phase = 'beta'
  const capabilities = render('#/capabilities', ctx, ui)
  for (const module of ctx.catalog.modules.filter((module) => module.phase !== 'beta')) assert.ok(!capabilities.includes(`href="#/modules/${module.id}"`), module.id)
  ui.modules.phase = 'beta'
  const modules = render('#/modules', ctx, ui)
  assert.ok(!modules.includes('href="#/modules/parking"'))
  const beta = render('#/beta')
  for (let n = 1; n <= 9; n++) assert.ok(beta.includes(`B${n}:`), `B${n}`)
  assert.match(beta, /go\/no-go/)
  assert.match(beta, /open/)
})

test('pending plan PR decisions, implementation delivery and proposed steps are visible without applying proposed scope', () => {
  const openId = firstOpen(() => true).id
  const state = { schemaVersion: 1, repository: 'owner/repo', ok: true, checkedAt: new Date().toISOString(), pullRequests: [
    { number: 161, kind: 'plan', title: '<Scope decision>', state: 'OPEN', blocks: [{ id: openId, title: 'Report scope', reason: 'Awaiting scope merge' }, { id: '99.1.1', title: 'Follow-up', proposed: true, followUps: [openId] }] },
    { number: 200, kind: 'delivery', title: 'Implementation', state: 'OPEN', stepId: openId, blocks: [] },
  ] }
  const context = { ...ctx, index: indexPlan(plan, { pullRequests: state }) }
  const decisions = render('#/decisions', context)
  assert.match(decisions, /Awaiting review \/ merge/)
  assert.match(decisions, /#161/)
  assert.match(decisions, /&lt;Scope decision&gt;/)
  assert.match(decisions, /#200/)
  assert.equal((decisions.match(/#200:/g) || []).length, 1, 'delivery appears once in the queue')
  const step = render(`#/steps/${openId}`, context)
  assert.match(step, /Implementation delivery/)
  assert.match(step, /blocked/)
  assert.match(step, /PR #161/)
  const pending = render('#/steps/99.1.1', context)
  assert.match(pending, /not approved scope and cannot start/)
  assert.equal(context.index.steps.has('99.1.1'), false)
})

test('repository state identifies the checkout and groups readable active, inactive and unknown claims', () => {
  const live = { generatedAt: '2026-11-03T15:00:00Z', branch: 'plan/<local>', head: 'abc1234', clean: false, totalCommits: 12, mainRef: 'origin/main', mainHead: 'b'.repeat(40), branches: [
    { name: 'step/3.3.1-one', kind: 'step', stepId: '3.3.1', active: true },
    { name: 'step/3.3.1-two', kind: 'step', stepId: '3.3.1', active: true },
    { name: 'step/4.7.2-old', kind: 'step', stepId: '4.7.2', active: false },
    { name: 'step/4.7.14-<unknown>', kind: 'step', stepId: '4.7.14' },
  ] }
  const c = { ...ctx, repositoryState: live, repositoryOnline: true, index: indexPlan(plan, { now: Date.parse(live.generatedAt) }) }
  const out = render('#/git', c)
  assert.match(out, /Checked locally/)
  assert.match(out, /Server checkout/)
  assert.match(out, /plan\/&lt;local&gt;/)
  assert.match(out, /Uncommitted local changes/)
  assert.match(out, /Claimed steps \(1\)/)
  assert.match(out, /Order cross-tab events/)
  assert.match(out, /claim-branches/)
  const active = out.slice(out.indexOf('Claimed steps'), out.indexOf('<details>'))
  assert.match(active, /step\/3.3.1-one/)
  assert.match(active, /step\/3.3.1-two/)
  assert.doesNotMatch(active, /step\/4.7.2-old|unknown/)
  assert.match(out, /Inactive step branches \(1 step\)/)
  assert.match(out, /Activity unknown \(1 step\)/)
  assert.match(out, /&lt;unknown&gt;/)
  assert.match(out, /data-repository-refresh/)
  assert.match(render('#/git', { ...c, repositoryOnline: false }), /freshness unverified/)
})

const queueContext = (prs, overrides = {}) => {
  const now = Date.parse('2026-11-03T15:00:00Z')
  const state = { schemaVersion: 1, repository: 'owner/repo', ok: true, checkedAt: new Date(now).toISOString(), pullRequests: prs, ...overrides }
  return { ...ctx, index: indexPlan(plan, { pullRequests: state, now }) }
}
const waitingPr = (number, fields = {}) => ({ number, kind: 'delivery', state: 'OPEN', title: `Waiting ${number}`, stepId: '4.7.14', ...fields })

test('overview and Decisions show the same mixed waiting queue, links, review states and count', () => {
  const context = queueContext([
    waitingPr(164, { title: '<Implementation>', reviewDecision: 'APPROVED' }),
    waitingPr(165, { kind: 'plan', stepId: null, draft: true, title: 'Scope draft' }),
    waitingPr(166, { kind: 'other', stepId: null, reviewDecision: 'CHANGES_REQUESTED' }),
  ])
  for (const route of ['#/overview', '#/decisions']) {
    const out = render(route, context)
    assert.match(out, /Awaiting review \/ merge <span class="chip chip-info">3<\/span>/)
    assert.match(out, /href="https:\/\/github.com\/owner\/repo\/pull\/164"/)
    assert.match(out, /&lt;Implementation&gt;/)
    assert.match(out, /href="#\/steps\/4.7.14"/)
    assert.match(out, /Implementation delivery/)
    assert.match(out, /Plan decision/)
    assert.match(out, /Other pull request/)
    assert.match(out, /Approved; merge pending/)
    assert.match(out, /Draft/)
    assert.match(out, /Changes requested/)
    assert.match(out, /data-pr-refresh/)
    assert.equal((out.match(/#164:/g) || []).length, 1)
  }
  assert.ok(render('#/overview', context).indexOf('Awaiting review / merge') < render('#/overview', context).indexOf('By workstream'))
  assert.equal(context.index.steps.get('4.7.14').step.status, ctx.index.steps.get('4.7.14').step.status)
})

test('overview shows the latest verified merged PR in a Last merge card, with fallback when missing', () => {
  const withMerge = queueContext([
    waitingPr(1086, { state: 'MERGED', mergeVerified: true, title: 'Earlier merge' }),
    waitingPr(1087, { state: 'MERGED', mergeVerified: true, title: 'Latest merge title' }),
    waitingPr(1088, { state: 'MERGED', mergeVerified: false, title: 'Not yet verified' }),
  ])
  const merged = render('#/overview', withMerge)
  assert.match(merged, /Last merge/)
  assert.match(merged, /#1087/)
  assert.match(merged, /Latest merge title/)
  assert.match(merged, /Merged on main/)

  const withoutMerge = render('#/overview')
  assert.match(withoutMerge, /Last merge/)
  assert.match(withoutMerge, /No verified merged pull request is available in current PR tracking\./)
})

test('verified merges leave the queue, unverified merges remain, and closed plan decisions remain separate', () => {
  const context = queueContext([
    waitingPr(170, { state: 'MERGED', mergeVerified: true }),
    waitingPr(171, { state: 'MERGED', mergeVerified: false }),
    waitingPr(172, { kind: 'plan', state: 'CLOSED', stepId: null, blocks: [{ id: '4.7.14', reason: 'Scope decision unresolved' }] }),
  ])
  const out = render('#/decisions', context)
  assert.doesNotMatch(out, /#170:/)
  assert.match(out, /#171:/)
  assert.match(out, /main verification pending/)
  assert.match(out, /Unresolved closed PR decisions/)
  assert.match(out, /#172:/)
  assert.match(out, /Closed without merge; decision required/)
  const empty = render('#/overview', queueContext([waitingPr(170, { state: 'MERGED', mergeVerified: true })]))
  assert.match(empty, /No PRs are awaiting review or merge/)
})

test('missing, failed and stale tracking never claim a verified empty waiting queue', () => {
  const missing = render('#/overview')
  assert.match(missing, /has not been synced/)
  assert.match(missing, /Waiting PRs are unknown/)
  for (const overrides of [{ ok: false }, { checkedAt: '2026-11-03T14:00:00Z' }]) {
    const empty = render('#/decisions', queueContext([], overrides))
    assert.match(empty, /0 last known/)
    assert.match(empty, /stale or unavailable/)
    assert.doesNotMatch(empty, /No PRs are awaiting review or merge/)
    const known = render('#/overview', queueContext([waitingPr(164)], overrides))
    assert.match(known, /1 last known/)
    assert.match(known, /#164:/)
    assert.match(known, /Sync unavailable or stale/)
  }
})

test('the Decisions tab lists answers still needed, excludes the rest, and says when nothing waits', () => {
  const q = (ask, blocking, extra = {}) => ({ id: ask.toLowerCase().replace(/\W+/g, '-'), ask, blocking, ...extra })
  const withQuestions = structuredClone(plan)
  const steps = withQuestions.workstreams.flatMap((w) => w.epics.flatMap((e) => e.steps))
  for (const s of steps) delete s.questions
  const open = steps.filter((s) => s.status !== 'complete')
  const done = steps.find((s) => s.status === 'complete')
  assert.ok(open.length >= 2 && done, 'the plan has two open steps and a completed one')
  open[0].questions = [q('Which vendor holds the keys', true, { why: 'Contracts differ', default: 'Keep the current vendor' }), q('Colour of the badge', false, { default: 'blue' })]
  open[1].questions = [q('Only a style choice', false, { default: 'plain' })]
  done.questions = [q('Asked after completion', true, { why: 'History' })]
  const indexed = indexPlan(withQuestions)
  assert.deepEqual(answersNeeded(indexed).map((e) => e.id), [open[0].id])
  const out = render('#/decisions', { ...ctx, plan: withQuestions, index: indexed })
  const section = out.slice(out.indexOf('Answers needed'), out.indexOf('</section>', out.indexOf('Answers needed')))
  assert.ok(out.indexOf('Answers needed') < out.indexOf('Open steps ranked'), 'listed above the ranking')
  assert.match(section, /Which vendor holds the keys/)
  assert.match(section, /Why it matters: Contracts differ/)
  assert.match(section, /Default: Keep the current vendor/)
  assert.ok(section.includes(`href="#/steps/${open[0].id}"`), 'links to the step')
  for (const absent of ['Colour of the badge', 'Only a style choice', 'Asked after completion']) assert.ok(!section.includes(absent), absent)

  // The empty human-decision fixture clears both questions and decision-kind steps.
  for (const s of steps) { delete s.questions; if (s.kind === 'decision') s.kind = 'build' }
  const empty = render('#/decisions', { ...ctx, plan: withQuestions, index: indexPlan(withQuestions) })
  assert.match(empty, /Answers needed/)
  assert.match(empty, /No open step is waiting on an answer\./)
})

test('Roadmap uses only Completed and Roadmap status choices and defaults to Roadmap', () => {
  const out = render('#/roadmap')
  const filter = out.match(/<select data-filter="roadmap.status">([\s\S]*?)<\/select>/)?.[1] || out.match(/data-filter="roadmap.status"[^>]*>([\s\S]*?)<\/select>/)?.[1]
  assert.ok(filter)
  assert.match(filter, /value="complete"[^>]*>Completed/)
  assert.match(filter, /value="roadmap"[^>]*selected[^>]*>Roadmap/)
  assert.doesNotMatch(filter, /value="all"|in_progress|incomplete/)
  assert.doesNotMatch(out, /Jump to module:/)
})
