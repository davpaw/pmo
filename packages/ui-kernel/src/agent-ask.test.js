import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'

const SERVICE = { method: 'POST', path: '/v1/schedule-optimizer/scenario-approval', label: 'Plan the schedule', effect: 'propose' }
const module = { id: 'test', role: { id: 'viewer', landing: 'home', label: 'Viewer' }, routes: [{ id: 'home', label: 'Records' }], state: () => { throw Error('no seed') }, platform: { roles: ['reader'], routes: { home: [{ id: 'records', label: 'your records', path: '/v1/test' }] } } }
const response = (body, status = 200) => ({ status, json: async () => body })
const INFO = { agent: 'scheduling', mode: 'replay', label: 'Demonstration response written for this demo, not from a live model', reads: ['highered.schedule-optimizer.scenario', 'highered.schedule-optimizer.simulation'], promptVersion: 'scheduling.v1', durationMs: 12 }
const STORED = { id: 'p1', rationale: 'Open more sections <b>before</b> registration.', citations: [{ ref: 'r1', label: 'Schedule scenario for 2026-fall' }] }
const setup = async (ask, locale = 'en') => {
  const calls = []
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', locale, fetchImpl: async (url, options = {}) => {
    const path = new URL(url).pathname
    calls.push({ path, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null })
    if (path.endsWith('session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
    if (path.endsWith('/ai/route')) return response({ service: SERVICE })
    if (path === '/v1/platform/agents/scheduling/ask') return ask()
    if (path === '/v1/platform/proposals/p1') return response({ proposal: STORED })
    return response({ data: { found: false } })
  } } })
  await store.ready
  await store.ask('Plan fall for a rise in demand')
  await store.submitSuggestion()
  return { store, calls, markup: () => renderAppHtml(store.getState(), store.meta) }
}

test('a schedule-plan suggestion goes to the server agent, and the draft shows why, what it read, the label and the trace', async () => {
  const { calls, markup } = await setup(() => response({ proposal: { id: 'p1', status: 'awaiting_approval' }, agent: INFO }, 202))
  assert.deepEqual(calls.find((c) => c.path === '/v1/platform/agents/scheduling/ask').body, { request: 'Plan fall for a rise in demand' })
  assert.equal(calls.some((c) => c.path === SERVICE.path), false, 'the browser must not post the service path itself')
  const out = markup()
  assert.match(out, /data-agent-result="drafted"/)
  assert.match(out, /Open more sections &lt;b&gt;before&lt;\/b&gt; registration\./)
  assert.match(out, /Schedule scenario for 2026-fall/)
  assert.match(out, /data-agent-label/)
  assert.match(out, /Demonstration response written for this demo, not from a live model/)
  assert.match(out, /scheduling\.v1/)
  assert.match(out, /highered\.schedule-optimizer\.simulation/)
})

test('the same draft reads in Spanish', async () => {
  const { markup } = await setup(() => response({ proposal: { id: 'p1', status: 'awaiting_approval' }, agent: INFO }, 202), 'es')
  const out = markup()
  assert.match(out, /Borrador para revisión/)
  assert.match(out, /Lo que leyó/)
  assert.doesNotMatch(out, /Drafted for review/)
})

test('a declined request says so and that nothing was drafted', async () => {
  const { markup } = await setup(() => response({ declined: true, reason: 'That is not a schedule change.', agent: INFO }))
  const out = markup()
  assert.match(out, /data-agent-result="declined"/)
  assert.match(out, /That is not a schedule change\./)
  assert.match(out, /Nothing was drafted\./)
  assert.match(out, /data-agent-label/)
})

test('a refusal, an unavailable agent and a refused role each say nothing was drafted', async () => {
  for (const [status, code, text] of [[503, 'AGENT_UNAVAILABLE', /could not get an answer from its model/], [422, 'AGENT_OUTPUT_REFUSED', /rules that bound the agent refused/], [403, 'ROLE_REQUIRED', /not allowed to ask this agent/]]) {
    const { markup } = await setup(() => response({ error: { code, message: 'x' } }, status))
    const out = markup()
    assert.match(out, /data-agent-result="not-drafted"/, code)
    assert.match(out, text, code)
    assert.match(out, /Nothing was drafted\./, code)
    assert.doesNotMatch(out, /data-agent-result="drafted"/, code)
  }
})

test('dropping the label or the trace from the answer fails', async () => {
  const { markup } = await setup(() => response({ proposal: { id: 'p1', status: 'awaiting_approval' }, agent: { ...INFO, label: null } }, 202))
  assert.doesNotMatch(markup(), /data-agent-label/, 'with no label supplied, none is invented')
  const full = await setup(() => response({ proposal: { id: 'p1', status: 'awaiting_approval' }, agent: INFO }, 202))
  assert.match(full.markup(), /data-agent-label/)
  assert.match(full.markup(), /data-agent-trace/)
})

test('other services and direct submissions are unchanged', async () => {
  const calls = []
  const store = createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const path = new URL(url).pathname
    calls.push({ path, body: options.body ? JSON.parse(options.body) : null })
    if (path.endsWith('session')) return response({ actor: { id: 'person-a', roles: ['reader'] } })
    if (path.endsWith('/ai/route')) return response({ service: { ...SERVICE, path: '/v1/other/request' } })
    if (path === '/v1/other/request') return response({ proposal: { id: 'p2', status: 'awaiting_approval' } }, 202)
    return response({ data: { found: false } })
  } } })
  await store.ready
  await store.ask('Request help')
  await store.submitSuggestion()
  assert.deepEqual(calls.find((c) => c.path === '/v1/other/request').body, { utterance: 'Request help', goal: 'Plan the schedule' })
  assert.equal(calls.some((c) => c.path.includes('/agents/')), false)
})

test('no interpretation of the Ask happens in the browser: neither ui-kernel nor ui-suite imports it', () => {
  const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
  const files = (dir) => readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile() && /\.(js|mjs|jsx)$/.test(e.name) && !/node_modules|dist/.test(e.parentPath || e.path)).map((e) => join(e.parentPath || e.path, e.name))
  const offenders = [...files(join(root, 'ui-kernel', 'src')), ...files(join(root, 'ui-suite', 'src'))].filter((f) => !f.endsWith('agent-ask.test.js') && /intent-experience/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(offenders, [])
})
