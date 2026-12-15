import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { schedulerModule, registrarSchedulerModule, schedulerApi } from './index.js'
const observed = { basis: 'observed', term: 'server-term', sections: 12345, hardViolations: 0, unassignedPct: 0 }
const response = (body, status = 200) => ({ status, json: async () => body })
const snapshot = data => JSON.stringify({ term: data.term, demandPct: data.demandPct ?? 100, roomOutage: data.roomOutage ?? null })
const proposal = extra => ({ id: 'server-proposal', revision: 'r1', status: 'awaiting_approval', workUnitIds: ['highered.schedule-optimizer.scenario-approval'], steps: [{ workUnitId: 'highered.schedule-optimizer.scenario-approval', payload: { term: 'server-term', demandPct: 130, roomOutage: 'server-room' } }], ...extra })
const rig = (routes = {}, actor = { id: 'scheduler', roles: ['scheduler'] }) => {
 const calls = []
 const store = createHost({ modules: [schedulerModule, registrarSchedulerModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
  const u = new URL(url), path = u.pathname + u.search, method = options.method || 'GET'; calls.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined })
  if (u.pathname === '/v1/platform/auth/session') return response({ actor })
  let value = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/schedule-optimizer/scenario' ? { data: observed } : path === '/v1/platform/inbox' ? { queue: [], recent: [] } : { proposals: [] })
  if (typeof value === 'function') value = await value(options)
  return Array.isArray(value) ? response(value[1], value[0]) : response(value)
 } } })
 return { store, calls, writes: () => calls.filter(call => call.method !== 'GET') }
}
const page = store => renderAppHtml(store.getState(), store.meta)
const submit = (store, name, values = {}, dataset = {}, action) => store.meta.bindings.submit[name](store, { dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } }, { submitter: { value: action } })

test('connected scheduling reads server scenarios without local simulations, gate edits or publishing', async () => {
 const { store, writes } = rig(); await store.ready
 assert.match(page(store), /server-term|12,345/)
 for (const action of ['setScenarioGate', 'simulateScenario', 'requestScenario', 'prepareHandoff']) assert.equal(store[action], undefined)
 assert.equal(store.setRole('registrar').ok, false)
 assert.equal(writes().length, 0)
 assert.equal(schedulerApi.allows('/v1/platform/proposals/p/execute', 'POST'), false)
})
test('modeled assumptions come from the server; failed/changed simulations cannot become a proposal', async () => {
 const modeled = { ...observed, basis: 'modeled', demandPct: 140, roomOutage: 'room-1' }
 const path = '/v1/schedule-optimizer/simulation?term=server-term&demandPct=140&roomOutage=room-1'
 const { store, calls, writes } = rig({ [path]: { data: modeled } }); await store.ready
 assert.equal((await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '201' })).code, 'INVALID_ASSUMPTIONS')
 await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '140', roomOutage: 'room-1' })
 assert.ok(calls.some(call => call.path === path)); assert.match(page(store), /Modeled scenario/)
 assert.equal((await submit(store, 'scheduler-propose', { rationale: 'Review this scenario.' }, { snapshot: snapshot(observed) })).code, 'SCENARIO_CHANGED')
 assert.equal(writes().length, 0)
})
test('scenario requests keep the server proposal id and never repeat or publish a local schedule', async () => {
 const { store, writes } = rig({ 'POST /v1/schedule-optimizer/scenario-approval': [202, { proposal: proposal() }] }); await store.ready
 const values = { rationale: 'Review the recorded scenario.' }, data = { snapshot: snapshot(observed) }
 const first = await submit(store, 'scheduler-propose', values, data)
 assert.equal(first.body.proposal.id, 'server-proposal')
 assert.equal(await submit(store, 'scheduler-propose', values, data), first)
 assert.equal(writes().length, 1); assert.deepEqual(writes()[0].body.payload, { term: 'server-term', demandPct: 100, roomOutage: null })
 assert.match(page(store), /server-proposal/); assert.equal(store.getState().resources['scheduler-scenario'].data.data.basis, 'observed')
 store.setConnection(false); assert.equal((await submit(store, 'scheduler-propose', values, data)).code, 'NOT_READY')
})
test('missing, denied, partial, expired and unavailable reads cannot offer or submit a scenario request', async () => {
 for (const value of [[200, { data: { found: false, notLoaded: true } }], [200, { data: { ...observed, partial: true } }], [403, { error: { code: 'FORBIDDEN' } }], [401, { error: { code: 'AUTHENTICATION_REQUIRED' } }], [501, { error: { code: 'NOT_IMPLEMENTED' } }]]) {
  const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': value }); await store.ready
  assert.doesNotMatch(page(store), /data-form="scheduler-propose"|Aspinwall|Fixture data/)
  assert.equal((await submit(store, 'scheduler-propose', { rationale: 'A reason.' }, { snapshot: snapshot(observed) })).code, 'NOT_READY')
  assert.equal(writes().length, 0)
 }
})
test('decisions require a current scheduling proposal and handoffs copy only the approved server assumptions', async () => {
 let current = proposal()
 const { store, writes } = rig({ '/v1/platform/inbox': () => ({ queue: current.status === 'awaiting_approval' ? [current, proposal({ id: 'foreign', workUnitIds: ['highered.finances.payment-plan'], steps: [] })] : [], recent: current.status === 'approved' ? [current] : [] }), 'POST /v1/platform/proposals/server-proposal/approve': () => { current = proposal({ revision: 'r2', status: 'approved' }); return { proposal: current } }, 'POST /v1/schedule-optimizer/scheduler-handoff': [202, { proposal: proposal({ id: 'handoff-proposal', status: 'awaiting_approval' }) }] }, { id: 'registrar', roles: ['registrar'] }); await store.ready
 assert.doesNotMatch(page(store), />foreign</)
 const values = { rationale: 'The evidence is complete.' }
 assert.equal((await submit(store, 'scheduler-handoff', values, { id: current.id, revision: current.revision })).code, 'PROPOSAL_CHANGED')
 assert.equal((await submit(store, 'scheduler-decision', values, { id: current.id, revision: 'r1' }, 'approve')).status, 200)
 assert.equal((await submit(store, 'scheduler-decision', values, { id: current.id, revision: 'r1' }, 'reject')).code, 'PROPOSAL_CHANGED')
 assert.equal((await submit(store, 'scheduler-handoff', values, { id: current.id, revision: 'r2' })).status, 202)
 assert.deepEqual(writes()[1].body.payload, { term: 'server-term', demandPct: 130, roomOutage: 'server-room', scenarioProposalId: current.id, scenarioRevision: 'r2' })
 assert.ok(writes().every(call => !call.path.endsWith('/execute')))
})
test('gate settings stay server owned and shared language/locale preferences format the existing view', async () => {
 const { store } = rig(); await store.ready
 store.setPreferences({ language: 'es-US', locale: 'de-DE', textSize: 1.25, reducedMotion: true })
 assert.match(page(store), /12\.345|Consultar escenario modelado/)
 store.navigate('scenario-gate'); await new Promise(resolve => setTimeout(resolve, 0))
 assert.match(page(store), /El servidor aplica la condición del escenario/); assert.doesNotMatch(page(store), /data-form="scenario-gate"/)
})
test('the connected Scenario gate screen lists server requests with who sent them, says what the server does not record, and invents no limit', async () => {
 const sent = proposal({ createdAt: '2026-10-18T14:00:00.000Z', facts: { requestedBy: { id: 'scheduler-demo' } }, approvals: [{ actorId: 'registrar-demo', role: 'registrar', at: '2026-10-18T15:00:00.000Z', rationale: 'Reviewed the evidence.' }], status: 'approved' })
 const waiting = proposal({ id: 'second', createdAt: '2026-10-19T14:00:00.000Z', facts: { requestedBy: { id: 'scheduler-demo' } } })
 const { store, writes } = rig({ '/v1/platform/inbox': { queue: [waiting, proposal({ id: 'foreign', workUnitIds: ['highered.finances.payment-plan'], steps: [] })], recent: [sent] } }, { id: 'registrar', roles: ['registrar'] }); await store.ready
 store.navigate('scenario-gate'); await new Promise(resolve => setTimeout(resolve, 0))
 const out = page(store)
 assert.match(out, /<h2>Scenario gate<\/h2>/)
 assert.match(out, /The server applies the scenario gate\. This screen cannot read or change the limit/)
 assert.match(out, /data-request="second"[\s\S]*Scenario approval · server-term · 130% of expected demand, room server-room out of service/)
 assert.match(out, /data-sent-by>scheduler-demo/)
 assert.match(out, /data-unassigned>The server does not record this on the request\./)
 assert.match(out, /Decided by registrar-demo: Reviewed the evidence\./)
 assert.match(out, /data-sent-group="waiting"[\s\S]*data-sent-group="decided"/)
 assert.match(out, /data-def="hard"/)
 assert.doesNotMatch(out, /foreign|data-form="scenario-gate"|data-action="prepare-handoff"|scheduler-decision/)
 assert.equal(writes().length, 0)
 store.setPreferences({ language: 'es-US' }); store.navigate('scenario-gate'); await new Promise(resolve => setTimeout(resolve, 20))
 assert.match(page(store), /Decidió registrar-demo: Reviewed the evidence\.[\s\S]*Restricción estricta/)
 assert.match(page(store), /El servidor no registra esto en la solicitud\./)
})
test('the connected Scenario screen compares the observed and modeled server scenarios from server fields only', async () => {
 const base = { basis: 'observed', term: 'server-term', sections: 700, unassigned: 0, unassignedPct: 0, hardViolations: 0, seatsShort: 0, seatUtilisationPct: 68.2, unassignedSections: [] }
 const modeled = { ...base, basis: 'modeled', demandPct: 140, roomOutage: 'room-1', unassigned: 14, unassignedPct: 2, seatsShort: 9, seatUtilisationPct: 70.5, unassignedSections: [{ id: 'sec-1', courseId: 'CRS100', reason: 'room-unavailable' }] }
 const path = '/v1/schedule-optimizer/simulation?term=server-term&demandPct=140&roomOutage=room-1'
 const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': { data: base }, [path]: { data: modeled } }); await store.ready
 let out = page(store)
 assert.match(out, /data-metric="unassigned"[\s\S]*No change/)
 assert.match(out, /No assumption has changed, so the what-if equals the current schedule/)
 await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '140', roomOutage: 'room-1' })
 out = page(store)
 assert.match(out, /data-metric="unassigned"[\s\S]*data-what>14 \(2%\)[\s\S]*data-diff><bdi>\+14 \(\+2 points\)/)
 assert.match(out, /data-metric="seatsShort"[\s\S]*data-diff><bdi>\+9/)
 assert.match(out, /data-section="sec-1"[\s\S]*CRS100[\s\S]*its room is out of service/)
 assert.match(out, /The server lists the sections that lose their room\. It does not list sections short of seats\./)
 assert.doesNotMatch(out, /data-room-picker/)
 store.setPreferences({ language: 'es-US' }); await new Promise(resolve => setTimeout(resolve, 20))
 assert.match(page(store), /Horario actual[\s\S]*Diferencia/)
 assert.equal(writes().length, 0)
})
