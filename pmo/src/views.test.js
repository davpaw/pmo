import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { toHtml } from './ui/index.js'
import { indexPlan } from './plan.js'
import { createRoadmapSnapshot } from './refresh-client.js'
import { DEFAULT_UI, NAV, answersNeeded, parseRoute, renderRoute } from './views.js'

// Normalize literals already present in fixture prose; keep the rendered-output detector strict.
const fixtureText = (text) => text.replaceAll('[object Object]', 'an object placeholder').replaceAll('undefined', 'a missing-value literal')
const load = (name) => JSON.parse(fixtureText(readFileSync(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), 'utf8')))
const plan = load('plan.json')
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
  ui.modules.kind = 'tooling'
  assert.ok(!render('#/decisions', ctx, ui).includes('HiddenIncompleteStep'), 'incomplete step hidden by the roadmap filter')
  const modules = render('#/modules', ctx, ui)
  assert.ok(modules.includes('PMO'))
  assert.ok(!modules.includes('Nope'))
})

test('the modules page separates built from planned modules and shows ownership', () => {
  const out = render('#/modules')
  assert.match(out, /not built/)
  assert.match(out, /built/)
  const detail = render('#/modules/tenancy')
  assert.match(detail, /server\/tenancy\/\*\*/)
  assert.match(detail, /May depend on/)
})

test('live git data appears when provided', () => {
  const live = { generatedAt: 'now', branch: 'main', head: 'abc1234', clean: true, totalCommits: 1, branches: [{ name: 'step/2.3.1-x', kind: 'step', stepId: '2.3.1' }], modules: {} }
  const out = render('#/git', { ...ctx, live })
  assert.match(out, /abc1234/)
  assert.match(out, /step\/2\.3\.1-x/)
  assert.match(render('#/git'), /No repository snapshot/)
})

test('pending PRs appear as decisions and claim branches remain readable and escaped',()=>{
 const state={schemaVersion:1,repository:'owner/project',checkedAt:new Date().toISOString(),ok:true,pullRequests:[{number:21,title:'<review pending>',url:'https://github.com/owner/project/pull/21',kind:'delivery',state:'OPEN',baseRefName:'main',headRefName:'step/1.1.2-work',blocks:[],checks:[]}]}
 const out=render('#/decisions',{...ctx,index:indexPlan(plan,{pullRequests:state})})
 assert.match(out,/#21/);assert.match(out,/&lt;review pending&gt;/)
 const gitOut=render('#/git',{...ctx,repositoryState:{generatedAt:new Date().toISOString(),branch:'step/1.1.2-long-name',head:'abc123',clean:false,branches:[]}})
 assert.match(gitOut,/step\/1\.1\.2-long-name/)
 assert.match(gitOut,/Uncommitted local changes/)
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

  for (const s of steps) delete s.questions
  const empty = render('#/decisions', { ...ctx, plan: withQuestions, index: indexPlan(withQuestions) })
  assert.match(empty, /Answers needed/)
  assert.match(empty, /No open step is waiting on an answer\./)
})

test('overview shows the latest verified merge and an unknown fallback', () => {
  const state = { schemaVersion: 1, repository: 'owner/project', checkedAt: new Date().toISOString(), ok: true, pullRequests: [
    { number: 21, title: 'Earlier merge', state: 'MERGED', mergeVerified: true, kind: 'delivery', url: 'https://github.com/owner/project/pull/21' },
    { number: 24, title: 'Latest merge', state: 'MERGED', mergeVerified: true, kind: 'delivery', url: 'https://github.com/owner/project/pull/24' },
    { number: 25, title: 'Unverified merge', state: 'MERGED', mergeVerified: false, kind: 'delivery', url: 'https://github.com/owner/project/pull/25' },
  ] }
  const merged = render('#/overview', { ...ctx, index: indexPlan(plan, { pullRequests: state }) })
  assert.match(merged, /Last merge/)
  assert.match(merged, /#24/)
  assert.match(merged, /Latest merge/)
  assert.match(merged, /Merged on main/)

  const missing = render('#/overview')
  assert.match(missing, /Last merge/)
  assert.match(missing, /No verified merged pull request is available in current PR tracking\./)
})

test('Roadmap offers Completed, Roadmap and All and defaults to Roadmap', () => {
  const out = render('#/roadmap')
  const filter = out.match(/<select data-filter="roadmap.status">([\s\S]*?)<\/select>/)?.[1] || out.match(/data-filter="roadmap.status"[^>]*>([\s\S]*?)<\/select>/)?.[1]
  assert.ok(filter)
  assert.match(filter, /value="complete"[^>]*>Completed/)
  assert.match(filter, /value="roadmap"[^>]*selected[^>]*>Roadmap/)
  assert.deepEqual([...filter.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]), ['complete', 'roadmap', 'all'])
  assert.doesNotMatch(out, /Jump to module:/)
})

test('roadmap filters do not narrow the immutable snapshot or workstream aggregates', () => {
  const source = { workstreams: [
    { id: '1', title: 'First', summary: 'first', epics: [{ id: '1.1', title: 'One', summary: 'one', steps: [
      { id: '1.1.1', title: 'Complete one', status: 'complete', modules: ['pmo'] },
      { id: '1.1.2', title: 'Roadmap one', status: 'roadmap', modules: ['pmo'] },
    ] }] },
    { id: '2', title: 'Second', summary: 'second', epics: [{ id: '2.1', title: 'Two', summary: 'two', steps: [
      { id: '2.1.1', title: 'Complete two', status: 'complete', modules: ['pmo'] },
    ] }] },
  ] }
  const snapshot = createRoadmapSnapshot({ plan: source, generatedAt: '2026-12-23T12:00:00.000Z', checkedAt: '2026-12-23T12:00:01.000Z', canonicalHead: 'a'.repeat(40) })
  const refreshed = { ...ctx, plan: snapshot.plan, index: snapshot.index, roadmapSnapshot: snapshot }
  const ui = DEFAULT_UI()
  ui.roadmap.status = 'complete'
  const roadmap = render('#/roadmap', refreshed, ui)
  assert.match(roadmap, /Complete one/)
  assert.match(roadmap, /Complete two/)
  assert.doesNotMatch(roadmap, /Roadmap one/)
  ui.roadmap.status = 'all'
  const allSteps = render('#/roadmap', refreshed, ui)
  for (const { step } of snapshot.index.steps.values()) assert.ok(allSteps.includes(step.title), step.title)
  const overview = render('#/overview', refreshed)
  assert.match(overview, /2<span class="muted"> \/ 3<\/span>/)
    assert.match(overview, /1\. First<\/strong><div class="muted">1 complete, 0 to finish, 1 roadmap/)
    assert.match(overview, /2\. Second<\/strong><div class="muted">1 complete, 0 to finish, 0 roadmap/)
  assert.equal(snapshot.rollup.overall.total, 3)
  assert.equal(snapshot.rollup.workstreams[0].counts.total, 2)
  assert.equal(snapshot.rollup.workstreams[1].counts.total, 1)
  assert.equal(snapshot.index.plan, snapshot.plan)
})

test('step detail reports a failed refresh as stale while retaining last-good provenance', () => {
  const open = [...ctx.index.steps.values()].find(({ step }) => step.status !== 'complete')
  const failed = { ...ctx, refresh: { facts: { status: 'error' } }, roadmapSnapshot: { generation: 'canonical-head:generation-time', checkedAt: '2026-12-23T12:00:00.000Z' } }
  const out = render(`#/steps/${open.id}`, failed)
  assert.match(out, /Roadmap refresh failed\. Showing last good snapshot canonical-head:generation-time, checked 2026-12-23T12:00:00\.000Z/)
})
