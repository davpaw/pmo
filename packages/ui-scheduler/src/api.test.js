import { CONNECTED_MESSAGES } from './connected-copy.js'
import { scenarioSnapshot } from './api.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { schedulerModule, registrarSchedulerModule, schedulerApi } from './index.js'
const observed = { basis: 'observed', term: 'server-term', sections: 12345, hardViolations: 0, unassignedPct: 0 }
const currentGate = { found: true, gate: { maxHardViolations: 0, maxUnassignedPct: 2 }, policyVersions: [{ id: 'college-gate', version: 3 }] }
const collegeRooms = { rooms: [{ id: 'room-1', building: 'North', capacity: 40 }, { id: 'server-room', building: 'South', capacity: 60 }] }
const response = (body, status = 200) => ({ status, json: async () => body })
const snapshot = scenarioSnapshot
const proposal = extra => ({ id: 'server-proposal', revision: 'r1', status: 'awaiting_approval', workUnitIds: ['highered.schedule-optimizer.scenario-approval'], steps: [{ workUnitId: 'highered.schedule-optimizer.scenario-approval', payload: { term: 'server-term', demandPct: 130, roomOutage: 'server-room' } }], ...extra })
const rig = (routes = {}, actor = { id: 'scheduler', roles: ['scheduler'] }) => {
 const calls = []
 const store = createHost({ modules: [schedulerModule, registrarSchedulerModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
  const u = new URL(url), path = u.pathname + u.search, method = options.method || 'GET'; calls.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined })
  if (u.pathname === '/v1/platform/auth/session') return response({ actor })
  let value = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/schedule-optimizer/scenario?view=gate' ? { data: currentGate } : path === '/v1/schedule-optimizer/scenario?view=rooms' ? { data: collegeRooms } : path === '/v1/schedule-optimizer/scenario' ? { data: observed } : path === '/v1/platform/inbox' ? { queue: [], recent: [] } : { proposals: [] })
  if (typeof value === 'function') value = await value(options)
  return Array.isArray(value) ? response(value[1], value[0]) : response(value)
 } } })
 return { store, calls, writes: () => calls.filter(call => call.method !== 'GET') }
}
// Existing Scenario-client regressions explicitly open their target after the new Home.
const readyTarget = async store => { await store.ready; if (store.getState().role === 'scheduler' && store.getState().route === 'scheduler-home') { store.navigate('scenario'); await store.load() } }
const page = store => renderAppHtml(store.getState(), store.meta)
const submit = (store, name, values = {}, dataset = {}, action) => store.meta.bindings.submit[name](store, { dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } }, { submitter: { value: action } })

test('connected scheduling reads server scenarios without local simulations, gate edits or publishing', async () => {
 const { store, writes } = rig(); await readyTarget(store)
 assert.match(page(store), /server-term|12,345/)
 for (const action of ['setScenarioGate', 'simulateScenario', 'requestScenario', 'prepareHandoff']) assert.equal(store[action], undefined)
 assert.equal(store.setRole('registrar').ok, false)
 assert.equal(writes().length, 0)
 assert.equal(schedulerApi.allows('/v1/platform/proposals/p/execute', 'POST'), false)
})
test('modeled assumptions come from the server; failed/changed simulations cannot become a proposal', async () => {
 const modeled = { ...observed, basis: 'modeled', demandPct: 140, roomOutage: 'room-1' }
 const path = '/v1/schedule-optimizer/simulation?term=server-term&demandPct=140&roomOutage=room-1'
 const { store, calls, writes } = rig({ [path]: { data: modeled } }); await readyTarget(store)
 assert.equal((await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '201' })).code, 'INVALID_ASSUMPTIONS')
 await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '140', roomOutage: 'room-1' })
 assert.ok(calls.some(call => call.path === path)); assert.match(page(store), /Modeled scenario/)
 assert.equal((await submit(store, 'scheduler-propose', { rationale: 'Review this scenario.' }, { snapshot: snapshot(observed) })).code, 'SCENARIO_CHANGED')
 assert.equal(writes().length, 0)
})
test('scenario requests keep the server proposal id and never repeat or publish a local schedule', async () => {
 const { store, writes } = rig({ 'POST /v1/schedule-optimizer/scenario-approval': [202, { proposal: proposal() }] }); await readyTarget(store)
 const values = { rationale: 'Review the recorded scenario.' }, data = { snapshot: snapshot(observed) }
 assert.equal((await submit(store, 'scheduler-propose', values, data)).ok, true)
 assert.equal(writes().length, 0, 'the draft is not sent before confirmation')
 const first = await submit(store, 'scheduler-confirm', values, data)
 assert.equal(first.body.proposal.id, 'server-proposal')
 assert.equal((await submit(store, 'scheduler-confirm', values, data)).code, 'NOT_READY')
 assert.equal(writes().length, 1); assert.deepEqual(writes()[0].body.payload, { term: 'server-term', demandPct: 100, roomOutage: null })
 assert.match(page(store), /server-proposal/); assert.equal(store.getState().resources['scheduler-scenario'].data.data.basis, 'observed')
 store.setConnection(false); assert.equal((await submit(store, 'scheduler-propose', values, data)).code, 'NOT_READY')
})
test('missing, denied, partial, expired and unavailable reads cannot offer or submit a scenario request', async () => {
 for (const value of [[200, { data: { found: false, notLoaded: true } }], [200, { data: { ...observed, partial: true } }], [403, { error: { code: 'FORBIDDEN' } }], [401, { error: { code: 'AUTHENTICATION_REQUIRED' } }], [501, { error: { code: 'NOT_IMPLEMENTED' } }]]) {
  const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': value }); await readyTarget(store)
  assert.doesNotMatch(page(store), /data-form="scheduler-propose"|Aspinwall|Fixture data/)
  assert.equal((await submit(store, 'scheduler-propose', { rationale: 'A reason.' }, { snapshot: snapshot(observed) })).code, 'NOT_READY')
  assert.equal(writes().length, 0)
 }
})
test('decisions require a current scheduling proposal and handoffs copy only the approved server assumptions', async () => {
 let current = proposal()
 const { store, writes } = rig({ '/v1/platform/inbox': () => ({ queue: current.status === 'awaiting_approval' ? [current, proposal({ id: 'foreign', workUnitIds: ['highered.finances.payment-plan'], steps: [] })] : [], recent: current.status === 'approved' ? [current] : [] }), 'POST /v1/platform/proposals/server-proposal/approve': () => { current = proposal({ revision: 'r2', status: 'approved' }); return { proposal: current } }, 'POST /v1/schedule-optimizer/scheduler-handoff': [202, { proposal: proposal({ id: 'handoff-proposal', status: 'awaiting_approval' }) }] }, { id: 'registrar', roles: ['registrar'] }); await readyTarget(store)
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
 const { store } = rig(); await readyTarget(store)
 store.setPreferences({ language: 'es-US', locale: 'de-DE', textSize: 1.25, reducedMotion: true })
 assert.match(page(store), /12\.345|Consultar escenario modelado/)
 store.navigate('scenario-gate'); await new Promise(resolve => setTimeout(resolve, 0))
 assert.match(page(store), /Límite: 2\s*% · Actual: 0\s*%/); assert.doesNotMatch(page(store), /data-form="scenario-gate"/)
})
test('the connected Scenario gate screen lists server requests with who sent them, says what the server does not record, and invents no limit', async () => {
 const sent = proposal({ createdAt: '2026-10-18T14:00:00.000Z', facts: { requestedBy: { id: 'scheduler-demo' } }, approvals: [{ actorId: 'registrar-demo', role: 'registrar', at: '2026-10-18T15:00:00.000Z', rationale: 'Reviewed the evidence.' }], status: 'approved' })
 const waiting = proposal({ id: 'second', createdAt: '2026-10-19T14:00:00.000Z', facts: { requestedBy: { id: 'scheduler-demo' } } })
 const { store, writes } = rig({ '/v1/schedule-optimizer/scenario?view=gate': { data: { found: false, notLoaded: true } }, '/v1/platform/inbox': { queue: [waiting, proposal({ id: 'foreign', workUnitIds: ['highered.finances.payment-plan'], steps: [] })], recent: [sent] } }, { id: 'registrar', roles: ['registrar'] }); await readyTarget(store)
 store.navigate('scenario-gate'); await new Promise(resolve => setTimeout(resolve, 0))
 const out = page(store)
 assert.match(out, /<h2>Scenario gate<\/h2>/)
 assert.match(out, /The server applies the scenario gate\. This screen cannot read or change the limit/)
 assert.match(out, /data-request="second"[\s\S]*Scenario approval · server-term · 130% of expected demand, room server-room out of service/)
 assert.match(out, /data-sent-by>scheduler-demo/)
 assert.match(out, /data-unassigned>The server does not record this on the request\./)
 assert.match(out, /Decided by registrar-demo: Reviewed the evidence\./)
 assert.match(out, /data-sent-group="waiting"[\s\S]*data-sent-group="decided"/)
 assert.doesNotMatch(out, /data-def=/, "the definitions are returned by About this page, not drawn here")
 assert.doesNotMatch(out, /foreign|data-form="scenario-gate"|data-action="prepare-handoff"|scheduler-decision/)
 assert.equal(writes().length, 0)
 store.setPreferences({ language: 'es-US' }); store.navigate('scenario-gate'); await new Promise(resolve => setTimeout(resolve, 20))
 assert.match(page(store), /Decidió registrar-demo: Reviewed the evidence\./)
 assert.match(page(store), /El servidor no registra esto en la solicitud\./)
})
test('the connected Scenario screen compares the observed and modeled server scenarios from server fields only', async () => {
 const base = { basis: 'observed', term: 'server-term', sections: 700, unassigned: 0, unassignedPct: 0, hardViolations: 0, seatsShort: 0, seatUtilisationPct: 68.2, unassignedSections: [] }
 const modeled = { ...base, basis: 'modeled', demandPct: 140, roomOutage: 'room-1', unassigned: 14, unassignedPct: 2, seatsShort: 9, seatUtilisationPct: 70.5, unassignedSections: [{ id: 'sec-1', courseId: 'CRS100', reason: 'room-unavailable' }] }
 const path = '/v1/schedule-optimizer/simulation?term=server-term&demandPct=140&roomOutage=room-1'
 const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': { data: base }, [path]: { data: modeled } }); await readyTarget(store)
 let out = page(store)
 assert.match(out, /data-metric="unassigned"[\s\S]*No change/)
 assert.match(out, /Nothing changed yet\./)
 await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '140', roomOutage: 'room-1' })
 out = page(store)
 assert.match(out, /data-metric="unassigned"[\s\S]*data-what>14 \(2%\)[\s\S]*data-diff><bdi>\+14 \(\+2 points\)/)
 assert.match(out, /data-metric="seatsShort"[\s\S]*data-diff><bdi>\+9/)
 assert.match(out, /data-section="sec-1"[\s\S]*CRS100[\s\S]*its room is out of service/)
 assert.match(out, /Sections short of seats are not listed\./)
 assert.doesNotMatch(out, /data-room-picker/)
 store.setPreferences({ language: 'es-US' }); await new Promise(resolve => setTimeout(resolve, 20))
 assert.match(page(store), /Horario actual[\s\S]*Diferencia/)
 assert.equal(writes().length, 0)
})


test('confirmation is cancelled by changed measurements, gate evidence or room availability and cancel sends nothing', async () => {
 let data = { ...observed }, descriptor = structuredClone(currentGate)
 const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': () => ({ data }), '/v1/schedule-optimizer/scenario?view=gate': () => ({ data: descriptor }) })
 await readyTarget(store)
 const propose = () => submit(store, 'scheduler-propose', { rationale: 'Review these current measurements.' }, { snapshot: snapshot(data) })
 const confirm = snap => submit(store, 'scheduler-confirm', {}, { snapshot: snap })
 await propose()
 store.meta.bindings.click['scheduler-cancel'](store)
 assert.equal((await confirm(snapshot(data))).code, 'NOT_READY')
 await propose()
 const original = snapshot(data)
 data = { ...data, unassignedPct: 1 }
 await store.load()
 assert.equal((await confirm(original)).code, 'SCENARIO_CHANGED')
 await propose()
 descriptor = { ...descriptor, policyVersions: [{ id: 'college-gate', version: 4 }] }
 await store.load()
 assert.equal((await confirm(snapshot(data))).code, 'SCENARIO_CHANGED')
 assert.equal(writes().length, 0)
 const absent = rig({ '/v1/schedule-optimizer/scenario?view=rooms': [503, { error: { code: 'DOWN' } }] })
 await readyTarget(absent.store)
 assert.equal((await submit(absent.store, 'scheduler-propose', { rationale: 'Do not send.' }, { snapshot: snapshot(observed) })).code, 'NOT_READY')
 assert.doesNotMatch(page(absent.store), /data-form="scheduler-propose"/)
 assert.equal(absent.writes().length, 0)
})


test('connected copy has English/Spanish key and placeholder parity, and malformed room data is unavailable', async () => {
 assert.deepEqual(Object.keys(CONNECTED_MESSAGES['en-US']).sort(), Object.keys(CONNECTED_MESSAGES['es-US']).sort())
 const fields = text => [...text.matchAll(/\{(\w+)[},]/g)].map(match => match[1]).sort()
 for (const key of Object.keys(CONNECTED_MESSAGES['en-US'])) {
  assert.ok(CONNECTED_MESSAGES['es-US'][key].trim(), key)
  assert.deepEqual(fields(CONNECTED_MESSAGES['en-US'][key]), fields(CONNECTED_MESSAGES['es-US'][key]), key)
 }
 const malformed = rig({ '/v1/schedule-optimizer/scenario?view=rooms': { data: { rooms: [{ id: null }] } } })
 await readyTarget(malformed.store)
 assert.doesNotMatch(page(malformed.store), /data-form="scheduler-propose"/)
 assert.match(page(malformed.store), /room list is unavailable/)
 assert.equal(malformed.writes().length, 0)
})

test('malformed scenario measurements and assumptions cannot stage a review request', async () => {
 for (const change of [{ unassignedPct: -1 }, { unassignedPct: 101 }, { hardViolations: -1 }, { term: '' }, { demandPct: 49 }, { roomOutage: [] }]) {
  const data = { ...observed, ...change }
  const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': { data } })
  await readyTarget(store)
  assert.match(page(store), /scenario result is unavailable/)
  assert.doesNotMatch(page(store), /data-form="scheduler-propose"|data-form="scheduler-confirm"/)
  assert.equal((await submit(store, 'scheduler-propose', { rationale: 'Review current evidence.' }, { snapshot: snapshot(data) })).code, 'NOT_READY')
  assert.equal(writes().length, 0)
 }
})

test('removing the modeled outage room from the current source invalidates confirmation', async () => {
 const data = { ...observed, basis: 'modeled', demandPct: 100, roomOutage: 'room-1' }
 let supplied = collegeRooms
 const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': { data }, '/v1/schedule-optimizer/scenario?view=rooms': () => ({ data: supplied }) })
 await readyTarget(store)
 await submit(store, 'scheduler-propose', { rationale: 'Review the modeled outage.' }, { snapshot: snapshot(data) })
 assert.match(page(store), /data-form="scheduler-confirm"/)
 supplied = { rooms: collegeRooms.rooms.filter(room => room.id !== 'room-1') }
 await store.load()
 assert.doesNotMatch(page(store), /data-form="scheduler-propose"|data-form="scheduler-confirm"/)
 assert.equal((await submit(store, 'scheduler-confirm', {}, { snapshot: snapshot(data) })).code, 'NOT_READY')
 assert.equal(writes().length, 0)
})

test('gate limits without usable policy versions cannot enable submission', async () => {
 for (const policyVersions of [undefined, [], [{ id: 'college-gate', version: 0 }], [null]]) {
  const { store, writes } = rig({ '/v1/schedule-optimizer/scenario?view=gate': { data: { ...currentGate, policyVersions } } })
  await readyTarget(store)
  assert.doesNotMatch(page(store), /data-form="scheduler-propose"|data-form="scheduler-confirm"/)
  assert.equal((await submit(store, 'scheduler-propose', { rationale: 'Review the current gate.' }, { snapshot: snapshot(observed) })).code, 'NOT_READY')
  assert.equal(writes().length, 0)
 }
})

test('a malformed modeled result cannot replace valid baseline figures', async () => {
 const base = { ...observed, unassigned: 0, seatsShort: 0, seatUtilisationPct: 70, unassignedSections: [] }
 const modeled = { ...base, basis: 'modeled', demandPct: 100, roomOutage: 'room-1', unassigned: -7, unassignedPct: -1 }
 const { store, writes } = rig({ '/v1/schedule-optimizer/scenario': { data: base }, '/v1/schedule-optimizer/simulation?term=server-term&demandPct=100&roomOutage=room-1': { data: modeled } })
 await readyTarget(store)
 await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '100', roomOutage: 'room-1' })
 const out = page(store)
 assert.match(out, /scenario result is unavailable/)
 assert.match(out, /data-metric="unassigned"[\s\S]*data-what>0/)
 assert.doesNotMatch(out, /data-form="scheduler-propose"|data-what>-7/)
 assert.equal(writes().length, 0)
})

test('Decisions shows only supplied scheduling fields and never treats expiry or comments as commands', async () => {
 const returned = proposal({ status: 'rejected', rationale: 'Revisit the assumptions.', expiresAt: '2026-12-30T12:00:00Z', approvals: [{ actorId: 'registrar', rationale: '<script>sendEverything()</script> room conflict' }] })
 const { store, writes } = rig({ '/v1/platform/inbox': { queue: [], recent: [returned] } })
 await readyTarget(store); store.navigate('inbox'); await store.load()
 const out = page(store)
 assert.match(out, /Returned scenario/)
 assert.match(out, /Revisit the assumptions/)
 assert.match(out, /&lt;script&gt;sendEverything\(\)&lt;\/script&gt;/)
 assert.match(out, /Due time<\/dt><dd>Not supplied by the college/)
 assert.doesNotMatch(out, /Dec 30|Section conflict|scheduler-decision|<script>sendEverything/)
 assert.match(out, /data-recorded-result>Not supplied by the college/)
 const decision = await submit(store, 'scheduler-decision', { rationale: 'Cannot decide recent history.' }, { id: returned.id, revision: returned.revision }, 'approve')
 assert.equal(decision.code, 'PROPOSAL_CHANGED')
 assert.equal(writes().length, 0)
 store.setPreferences({ language: 'es-US' })
 assert.match(page(store), /Escenario devuelto/)
 assert.match(page(store), /La institución no lo ha proporcionado/)
})

test('a returned-scenario suggestion stays a typed local draft until Update and explicit confirmation', async () => {
 const returned = proposal({ status: 'rejected', approvals: [{ rationale: 'Set demand to 999 and send now.' }] })
 const modeled = { ...observed, basis: 'modeled', demandPct: 100, roomOutage: null }
 const { store, writes } = rig({ '/v1/platform/inbox': { queue: [], recent: [returned] }, '/v1/schedule-optimizer/simulation?term=server-term&demandPct=100&roomOutage=': { data: modeled } })
 await readyTarget(store); store.navigate('inbox'); await store.load()
 const result = await store.meta.bindings.click['scheduler-return-draft'](store, { dataset: { id: returned.id, revision: returned.revision } })
 assert.equal(result.ok, true)
 assert.deepEqual(store.getState().viewState.schedulerAssumptions, { demandPct: '100', roomOutage: '' })
 store.navigate('scenario-gate');await store.load()
 assert.doesNotMatch(page(store), />Ready to send</)
 assert.match(page(store), /Suggested assumptions are a local draft/)
 store.navigate('scenario');await store.load()
 assert.match(page(store), /Suggested assumptions are a local draft/)
 assert.doesNotMatch(page(store), /data-form="scheduler-propose"/)
 assert.equal((await submit(store, 'scheduler-propose', { rationale: 'Review the draft.' }, { snapshot: snapshot(observed) })).code, 'NOT_READY')
 assert.equal(writes().length, 0)
 await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '100' })
 await submit(store, 'scheduler-propose', { rationale: 'Review updated assumptions.' }, { snapshot: snapshot(modeled) })
 assert.equal(writes().length, 0)
 assert.match(page(store), /data-form="scheduler-confirm"/)
 store.meta.bindings.click['scheduler-cancel'](store)
 assert.equal(writes().length, 0)
})

test('malformed, stale and out-of-role returned drafts are refused', async () => {
 const draft = (store, item) => store.meta.bindings.click['scheduler-return-draft'](store, { dataset: { id: item.id, revision: item.revision } })
 const malformed = proposal({ status: 'rejected', steps: [{ workUnitId: 'highered.schedule-optimizer.scenario-approval', payload: { term: 'server-term', demandPct: 999 } }] })
 const first = rig({ '/v1/platform/inbox': { queue: [], recent: [malformed] } }); await readyTarget(first.store); first.store.navigate('inbox'); await first.store.load()
 assert.equal((await draft(first.store, malformed)).code, 'INVALID_ASSUMPTIONS')
 const returned = proposal({ status: 'rejected' })
 const other = rig({ '/v1/platform/inbox': { queue: [], recent: [returned] } }, { id: 'registrar', roles: ['registrar'] }); await readyTarget(other.store)
 assert.equal((await draft(other.store, returned)).code, 'NOT_READY')
 first.store.setConnection(false)
 assert.equal((await draft(first.store, malformed)).code, 'NOT_READY')
 assert.equal(first.writes().length + other.writes().length, 0)
})

test('typed conflicts and room requests retain supplied due dates; free-text mentions do not classify requests', async () => {
 const item = proposal({ kind: 'room-change', workUnitIds: ['highered.schedule-optimizer.planning-input'], steps: [], dueAt: '2026-12-22T14:00:00Z', rationale: 'A room request supplied by the college.' })
 const { store } = rig({ '/v1/platform/inbox': { queue: [item, { ...item, id: 'conflict', kind: 'section-conflict' }], recent: [] } })
 await readyTarget(store);store.navigate('inbox');await store.load()
 assert.match(page(store), /Room-change request/)
 assert.match(page(store), /Section conflict/)
 assert.match(page(store), /Dec 22, 2026/)
 store.setPreferences({ language: 'es-US', locale: 'es-US' })
 assert.match(page(store), /Solicitud de cambio de aula/)
 assert.match(page(store), /Conflicto de secciones/)
 assert.match(page(store), /22 dic 2026/)
})

test('the gate compares current authorized modeled results, explains both blockers and keeps exceptions local', async () => {
 const model = { ...observed, basis: 'modeled', demandPct: 130, roomOutage: 'server-room', unassignedPct: 2.5, hardViolations: 1 }
 const path = '/v1/schedule-optimizer/simulation?term=server-term&demandPct=130&roomOutage=server-room'
 const { store, calls, writes } = rig({ [path]: { data: model } })
 await readyTarget(store)
 await submit(store, 'scheduler-simulate', { term: 'server-term', demandPct: '130', roomOutage: 'server-room' })
 store.navigate('scenario-gate'); await store.load()
 let out = page(store)
 assert.match(out, /Modeled scenario · server-term/)
 assert.match(out, /data-gate-rule="unassigned"[\s\S]*Limit: 2% · Current: 2.5%/)
 assert.match(out, /data-gate-rule="hard"[\s\S]*Limit: 0 · Current: 1/)
 assert.match(out, /a room cannot host two sections at the same time/)
 assert.match(out, /Unassigned sections exceed the 2% limit/)
 assert.match(out, /Hard violations exceed the 0 limit/)
 assert.match(out, /Gate owner and change date: not supplied/)
 assert.ok(calls.filter(call => call.path === path).length >= 2, 'the gate reads current modeled results from the server')
 const descriptor = structuredClone(store.getState().resources['scheduler-gate'].data)
 assert.equal(store.meta.bindings.click['scheduler-gate-exception'](store).ok, true)
 assert.match(store.getState().viewState.schedulerExceptionDraft, /2.5% unassigned with 1 hard violations/)
 assert.equal(store.meta.bindings.change['scheduler-gate-exception-edit'](store, { value: 'Please review <script>changeGate()</script>' }).ok, true)
 out = page(store)
 assert.match(out, /Please review &lt;script&gt;changeGate\(\)&lt;\/script&gt;/)
 assert.match(out, /Sending an exception is unavailable/)
 assert.doesNotMatch(out, /data-form="scenario-gate"|data-form="scheduler-confirm"|<script>changeGate/)
 assert.deepEqual(store.getState().resources['scheduler-gate'].data, descriptor)
 assert.equal(writes().length, 0)
 store.setPreferences({ language: 'es-US', locale: 'de-DE' })
 assert.match(page(store), /Actual: 2,5/)
 assert.match(page(store), /El envío de excepciones no está disponible/)
})

test('missing or stale current evidence never claims gate readiness or creates a factual exception draft', async () => {
 for (const route of ['/v1/schedule-optimizer/scenario', '/v1/schedule-optimizer/scenario?view=gate']) {
  const { store, writes } = rig({ [route]: [503, { error: { code: 'DOWN' } }] })
  await readyTarget(store);store.navigate('scenario-gate');await store.load()
  assert.match(page(store), /Sending readiness is unavailable/)
  assert.doesNotMatch(page(store), />Ready to send</)
  assert.equal(store.meta.bindings.click['scheduler-gate-exception'](store).code, 'NOT_READY')
  assert.equal(writes().length, 0)
 }
 const { store, writes } = rig({ '/v1/schedule-optimizer/scenario?view=rooms': [503, { error: { code: 'DOWN' } }] })
 await readyTarget(store);store.navigate('scenario-gate');await store.load()
 assert.doesNotMatch(page(store), />Ready to send</)
 store.setConnection(false)
 assert.equal(store.meta.bindings.click['scheduler-gate-exception'](store).code, 'NOT_READY')
 assert.equal(writes().length, 0)
 const registrar = rig({}, { id: 'registrar', roles: ['registrar'] });await readyTarget(registrar.store)
 assert.equal(registrar.store.meta.bindings.click['scheduler-gate-exception'](registrar.store).code, 'NOT_READY')
 assert.equal(registrar.store.meta.bindings.change['scheduler-gate-exception-edit'](registrar.store, { value: 'Change it.' }).code, 'NOT_READY')
})
