import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { institutionalResearchModule, dataStewardModule } from './index.js'
const response = (body, status = 200) => ({ status, json: async () => body })
const definition = { title: 'Server report', metrics: [{ id: 'enrollment.headcount', as: 'headcount' }], dimensions: ['term'] }
const report = { id: 'report-1', owner: 'analyst', author: 'analyst', version: 1, state: 'draft', title: definition.title, definition }
const proposal = { id: 'report-proposal', status: 'awaiting_approval', revision: 'proposal-r1', facts: { requestedBy: { id: 'analyst' } }, workUnitIds: ['highered.reports.report-build'] }
const rig = (routes = {}, actor = { id: 'analyst', roles: ['institutional-research'] }, module = institutionalResearchModule) => {
 const calls = []
 const store = createHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
  const path = new URL(url).pathname, method = options.method || 'GET'; calls.push({ path, method, body: options.body && JSON.parse(options.body) })
  if (path === '/v1/platform/auth/session') return actor === 401 ? response({ error: { code: 'SESSION_EXPIRED' } }, 401) : response({ actor })
  const body = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/platform/reports' ? { reports: [report] } : path.endsWith('/inbox') ? { queue: [proposal], recent: [] } : { proposals: [proposal] })
  return Array.isArray(body) ? response(body[1], body[0]) : response(body)
 } } })
 return { store, calls, writes: () => calls.filter(call => call.method !== 'GET') }
}
const page = store => renderAppHtml(store.getState(), store.meta)
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } })
const navigate = async (store, route) => { store.navigate(route); await new Promise(resolve => setTimeout(resolve, 0)) }

test('configured Reports has no local designer, library, metric or scheduler mutations and preserves unavailable operations', async () => {
 const { store, writes } = rig(); await store.ready
 assert.match(page(store), /Server report|reports-design/); assert.doesNotMatch(page(store), /queued for|Drafted by the built-in reader/)
 for (const action of ['designReport', 'sendReport', 'proposeMetric', 'runAgents', 'subscribeToReport']) assert.equal(store[action], undefined)
 await navigate(store, 'metrics'); assert.match(page(store), /Custom metric proposals.*no connected HTTP operation/)
 assert.equal(writes().length, 0)
 store.setPreferences({ language: 'es-US', locale: 'de-DE', textSize: 1.25, reducedMotion: true })
 assert.match(page(store), /métricas personalizadas/)
})
test('a server design saves one draft and publication uses the observed report version', async () => {
 const { store, writes } = rig({ 'POST /v1/platform/reports/design': { design: { status: 'ok', definition } }, 'POST /v1/platform/reports': [201, { report }], 'POST /v1/reports/report-build': [202, { proposal }] }); await store.ready
 const design = store.meta.bindings.submit['reports-design']
 await design(store, form({ question: 'Show enrollment headcount by term.' })); assert.match(page(store), /Server draft/)
 await store.meta.bindings.click['reports-save'](store); assert.equal((await store.meta.bindings.click['reports-save'](store)).code, 'NOT_READY')
 assert.deepEqual(writes().find(call => call.path === '/v1/platform/reports').body.definition, definition)
 const binding = store.meta.bindings.submit['reports-request'], input = form({ rationale: 'Review the current definition.' }, { id: report.id, version: '1' })
 const first = await binding(store, input, { submitter: { value: 'report-build' } }), second = await binding(store, input, { submitter: { value: 'report-build' } })
 assert.equal(first, second); assert.equal(writes().filter(call => call.path === '/v1/reports/report-build').length, 1)
 assert.deepEqual(writes().at(-1).body.payload, { reportId: 'report-1', version: 1 })
 assert.equal((await binding(store, form({ rationale: 'Reason' }, { id: report.id, version: '2' }), { submitter: { value: 'report-build' } })).code, 'REPORT_CHANGED')
})
test('steward review uses the current proposal revision, blocks self review and preserves a server refusal', async () => {
 const { store, writes } = rig({ 'POST /v1/platform/proposals/report-proposal/approve': [403, { error: { code: 'SELF_APPROVAL' } }] }, { id: 'steward', roles: ['data-steward'] }, dataStewardModule); await store.ready
 assert.match(page(store), /report-proposal|Approve/)
 const binding = store.meta.bindings.submit['reports-decision'], input = form({ rationale: 'Review purpose and suppression.' }, { id: proposal.id, revision: proposal.revision, resource: 'reports-inbox' })
 assert.equal((await binding(store, input, { submitter: { value: 'approve' } })).status, 403)
 assert.deepEqual(writes()[0].body, { rationale: 'Review purpose and suppression.', baseRevision: proposal.revision })
 assert.match(page(store), /SELF_APPROVAL/)
 assert.equal((await binding(store, form({ rationale: 'Reason' }, { ...input.dataset, revision: 'old' }), { submitter: { value: 'approve' } })).code, 'PROPOSAL_CHANGED')
 const self = rig({}, { id: 'analyst', roles: ['data-steward'] }, dataStewardModule); await self.store.ready
 assert.equal((await self.store.meta.bindings.submit['reports-decision'](self.store, input, { submitter: { value: 'approve' } })).code, 'NOT_AVAILABLE')
 assert.equal(self.writes().length, 0)
})
test('a published run renders only aggregate projections and never hidden counts, sizes or private fields', async () => {
 const { store } = rig({ '/v1/platform/reports': { reports: [{ ...report, state: 'published' }] }, 'POST /v1/platform/reports/report-1/run': { result: { title: 'Safe aggregate', asOf: '2026-12-05', columns: [{ id: 'term', kind: 'dimension' }, { id: 'headcount', kind: 'metric', label: 'Headcount' }], rows: [{ dims: { term: 'F26', name: 'PRIVATE-CANARY' }, values: { headcount: 3, studentId: 'PRIVATE-CANARY' }, sizes: { headcount: 3 }, suppressed: { headcount: true }, basis: { headcount: 'observed' } }] } } }); await store.ready; await navigate(store, 'library')
 await store.meta.bindings.click['reports-run'](store, { dataset: { id: report.id, version: '1' } })
 assert.match(page(store), /Hidden/); assert.doesNotMatch(page(store), /PRIVATE-CANARY/)
 store.setPreferences({ language: 'es-US', locale: 'de-DE' }); assert.match(page(store), /Oculto/); assert.match(page(store), /05.12.2026/)
})
test('missing, partial, denied, expired and unavailable reads block design and save without seeded records', async () => {
 for (const read of [[200, { data: { found: false, notLoaded: true } }], [200, { data: { partial: true } }], [403, { error: { code: 'FORBIDDEN' } }], [501, { error: { code: 'NOT_IMPLEMENTED' } }], [503, { error: { code: 'UNAVAILABLE' } }]]) {
  const { store, writes } = rig({ '/v1/platform/reports': read }); await store.ready
  assert.equal((await store.meta.bindings.submit['reports-design'](store, form({ question: 'Show enrollment headcount by term.' }))).code, 'NOT_READY')
  assert.equal((await store.meta.bindings.click['reports-save'](store)).code, 'NOT_READY'); assert.equal(writes().length, 0)
  assert.doesNotMatch(page(store), /Drafted by the built-in reader|Today’s numbers/)
 }
 for (const actor of [401, { id: 'student', roles: ['student'] }]) {
  const { store, writes } = rig({}, actor); await store.ready
  assert.equal((await store.meta.bindings.submit['reports-design'](store, form({ question: 'Show enrollment headcount by term.' }))).code, 'NOT_READY'); assert.equal(writes().length, 0)
 }
})
test('the steward review is a shared decision card: same form and decisions; an approved item needs no reason to run', async () => {
 const { store } = rig({}, { id: 'steward', roles: ['data-steward'] }, dataStewardModule); await store.ready
 const out = page(store)
 assert.match(out, /data-form="reports-decision" data-id="report-proposal" data-revision="proposal-r1" data-resource="reports-inbox"/)
 assert.match(out, /name="rationale" required rows="3" maxlength="2000" minlength="3"/)
 assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map(match => match[1]), ['approve', 'reject'])
 assert.doesNotMatch(out, /class="btn" name=|class="card"><h3>report-proposal/)
 const approved = rig({ '/v1/platform/inbox': { queue: [{ ...proposal, status: 'approved' }], recent: [] } }, { id: 'steward', roles: ['data-steward'] }, dataStewardModule); await approved.store.ready
 const run = page(approved.store)
 assert.match(run, /name="operation" value="execute"/)
 assert.doesNotMatch(run, /<textarea/)
})
