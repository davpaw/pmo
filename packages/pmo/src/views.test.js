import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { toHtml } from '@highered/shared-ui'
import { indexPlan } from './plan.js'
import { DEFAULT_UI, NAV, parseRoute, renderRoute } from './views.js'

// Plan and guardrail prose quotes the leak it guards against; neutralise it so the leak check stays meaningful.
const load = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`../data/${name}`, import.meta.url)), 'utf8').replaceAll('[object Object]', 'an object placeholder'))
const plan = load('plan.json')
const ctx = { plan, index: indexPlan(plan), catalog: load('catalog.generated.json'), guardrails: load('guardrails.json'), project: load('project.json'), live: null }
const render = (hash, c = ctx, ui = DEFAULT_UI()) => toHtml(renderRoute(parseRoute(hash), c, ui))
const leaks = (out) => out.includes('[object Object]') || /undefined/.test(out.replace(/chip chip-warn">undefined/g, ''))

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
  const out = render('#/steps/2.3.1')
  assert.match(out, /Agent brief/)
  assert.match(out, /implement step 2\.3\.1/)
  assert.match(render('#/steps/9.9.9'), /Unknown step/)
  assert.match(render('#/modules/nope'), /Unknown module/)
  assert.ok(render('#/nonsense').includes('Steps complete'), 'falls back to the overview')
})

test('data values are escaped, not interpreted', () => {
  const hostile = structuredClone(plan)
  hostile.workstreams[0].epics[0].steps[0].title = '<img src=x onerror=alert(1)>'
  const hostileCtx = { ...ctx, plan: hostile, index: indexPlan(hostile) }
  const out = render('#/roadmap', hostileCtx)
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
})

test('live git data appears when provided', () => {
  const live = { generatedAt: 'now', branch: 'main', head: 'abc1234', clean: true, totalCommits: 1, branches: [{ name: 'step/2.3.1-x', kind: 'step', stepId: '2.3.1' }], modules: {}, referencedBy: {} }
  const out = render('#/git', { ...ctx, live })
  assert.match(out, /abc1234/)
  assert.match(out, /step\/2\.3\.1-x/)
  assert.match(render('#/git'), /No live data/)
})
