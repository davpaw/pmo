import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { apiRequests } from './api.js'
import { ROUTED_UNITS } from './decisions-copy.js'
import { REQUESTS_MESSAGES } from './requests-copy.js'
import { requestsBindings } from './requests-actions.js'
import { renderDecisionInbox, seedProposals } from './index.js'

// Step 8.30.3: the Decisions screen, from the fields the platform sends.
const EN = { role: 'registrar', actor: { id: 'r1', roles: ['registrar'] }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' }, connection: { lastCheckedAt: '2026-12-15T09:05:00Z' } }
const ES = { ...EN, preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }
const waiting = (extra = {}) => ({
  id: 'p1', status: 'awaiting_approval', revision: 'r1', agentId: 'agent', subjectId: 'S100', workUnitIds: ['highered.registration.registration-change'], intent: { goal: 'Drop MATH 120' },
  createdAt: '2026-12-14T15:30:00Z', expiresAt: '2026-12-16T15:30:00Z', decision: { outcome: 'needs_approval', requiredApprovals: [{ role: 'registrar' }, { role: 'advisor' }] },
  effects: [{ notice: 'Approving records this decision and sends it to the registrar to carry out.' }], steps: [], ...extra,
})
const inbox = (queue, recent = [], state = EN) => toHtml(apiRequests.render('inbox', { queue, recent }, state))

test('every routed kind is a real proposing work unit with a name in both languages', () => {
  for (const [role, units] of Object.entries(ROUTED_UNITS)) {
    assert.ok(units.length, role)
    for (const [module, key] of units) {
      const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === `highered.${module}.${key}`)
      assert.ok(unit && unit.effect === 'propose', `${module}.${key}`)
      for (const language of Object.keys(REQUESTS_MESSAGES)) assert.ok(REQUESTS_MESSAGES[language][`unit.${key}`], `${language} unit.${key}`)
    }
  }
})

test('an empty inbox says what was read, when, and what is routed to this office', () => {
  const out = inbox([], [])
  assert.match(out, /Inbox read Dec 15, 2026, 9:05 AM\. Nothing is waiting for your decision\. No recent decisions are shown\./)
  assert.match(out, /data-inbox-empty/); assert.match(out, /no request needs your decision/)
  assert.match(out, /data-routed-unit="highered\.registration\.registration-change">Add, drop or swap a class/)
  assert.match(out, /data-routed-unit="highered\.records\.record-correction"/)
  assert.match(inbox([], [], { ...EN, connection: {} }), /The time of the read was not recorded\./)
  assert.match(inbox([], [], { ...EN, role: 'executive' }), /The kinds routed to your role are not listed here/)
  const es = inbox([], [], ES)
  assert.match(es, /Bandeja leída 15 dic 2026/); assert.match(es, /Nada espera su decisión/); assert.match(es, /Agregar, dar de baja o cambiar una clase/)
})

test('each waiting request shows who it is for, the effect, when it is due and who decides', () => {
  const out = inbox([waiting(), waiting({ id: 'p2', decision: undefined, expiresAt: undefined, effects: [], subjectId: undefined, intent: { goal: 'x', subject: { id: 'S9' } } })])
  assert.match(out, /1 request is waiting|2 requests are waiting/)
  assert.match(out, /data-fact="asked">S100</); assert.match(out, /data-fact="asked">S9</)
  assert.match(out, /data-fact="effect"><ul><li>Approving records this decision/)
  assert.match(out, /data-fact="due">Dec 16, 2026, 3:30 PM</)
  assert.match(out, /data-fact="decides">the registrar and your advisor</)
  assert.match(out, /data-fact="due">Not stated by the platform</); assert.match(out, /data-fact="decides">Not stated by the platform</)
  const es = inbox([waiting()], [], ES)
  assert.match(es, /<dt>Pedida para<\/dt>/); assert.match(es, /data-fact="decides">registro académico y su asesor</); assert.match(es, />Aprobar</); assert.match(es, />Redactar un motivo para aprobar</)
})

test('recent decisions show the reason given, or say where to find it', () => {
  const out = inbox([], [waiting({ status: 'rejected', history: [{ status: 'rejected', at: '2026-12-15T08:00:00Z', detail: 'Section is closed.' }] }), waiting({ id: 'p3', status: 'rejected' })])
  assert.match(out, /Reason: Section is closed\./); assert.match(out, /data-request-reason="open"/)
  assert.doesNotMatch(out, /No recent decisions have been recorded/)
  assert.match(inbox([], []), /No decisions have been recorded recently\./)
})

test('a drafted reason is offered beside the form, fills only the reason box, and the decision form is unchanged', () => {
  const out = inbox([waiting()])
  assert.match(out, /data-reason-drafts/)
  const drafts = [...out.matchAll(/data-action="requests-draft-reason" data-text="([^"]*)"/g)].map((item) => item[1])
  assert.equal(drafts.length, 2); assert.match(drafts[0], /I reviewed Drop MATH 120 and approve it/); assert.match(drafts[1], /decline it because$/)
  assert.ok(out.indexOf('data-reason-drafts') > out.indexOf('<form class="ds-decision__form"') && out.indexOf('data-reason-drafts') < out.indexOf('value="approve"'))
  assert.match(out, /Nothing is recorded until you approve or decline\./)
  assert.deepEqual([...out.matchAll(/type="submit"[^>]*name="decision" value="([a-z]+)"/g)].map((item) => item[1]), ['approve', 'reject'])
  assert.match(out, /<button type="button"[^>]*data-action="requests-draft-reason"/)
  const field = { value: 'typed', focus() { this.focused = true } }
  const store = new Proxy({}, { get() { throw new Error('the draft must not touch the store') } })
  const button = { dataset: { text: drafts[0] }, closest: () => ({ elements: { rationale: field } }) }
  assert.deepEqual(requestsBindings.click['requests-draft-reason'](store, button), { ok: true })
  assert.equal(field.value, drafts[0]); assert.equal(field.focused, true)
  assert.deepEqual(requestsBindings.click['requests-draft-reason'](store, { dataset: {}, closest: () => null }), { ok: false, code: 'NO_REASON_FIELD' })
  assert.doesNotMatch(inbox([waiting({ status: 'approved' })]), /requests-draft-reason/)
})

test('server text stays escaped on the decisions screen', () => {
  const out = inbox([waiting({ subjectId: '<img src=x onerror=alert(1)>', intent: { goal: '<script>1</script>' }, effects: [{ notice: '<i>n</i>' }] })])
  assert.doesNotMatch(out, /<img|<script|<i>n/)
  assert.doesNotMatch(out, /data-text="[^"]*<script/)
})

test('the demonstration inbox also names what is routed to the office when nothing waits', () => {
  const proposals = seedProposals().map((item) => ({ ...item, status: 'approved' }))
  const out = toHtml(renderDecisionInbox({ proposals, role: 'registrar', selectedProposalId: null, consent: {}, platform: { mode: 'live' }, preferences: EN.preferences }))
  assert.match(out, /data-decisions-routed/); assert.match(out, /Clear a registration hold/)
})

// Step 8.24.16: the connected data steward inbox names the reports routed to the role and never speaks of a student's plan.
test('the data steward inbox lists the reports routed to the role, in both languages, and omits the student-plan sentence', () => {
  const out = inbox([], [], { ...EN, role: 'data-steward' })
  assert.match(out, /data-routed-unit="highered\.reports\.report-build">Publish a report/)
  assert.match(out, /data-routed-unit="highered\.reports\.report-export">Export aggregate figures/)
  assert.match(out, /data-routed-unit="highered\.reports\.report-subscription">Subscribe to a report/)
  assert.equal((out.match(/data-routed-unit=/g) ?? []).length, 3)
  assert.doesNotMatch(out, /not listed here|Opening a student plan|student can see it/)
  const es = inbox([], [], { ...ES, role: 'data-steward' })
  assert.match(es, /Publicar un informe/); assert.match(es, /Exportar cifras agregadas/); assert.match(es, /Suscribirse a un informe/)
  assert.doesNotMatch(es, /Abrir el plan de un estudiante|no se listan aquí/)
})

test('the registrar, the advisor and every other role read as before', () => {
  for (const role of ['registrar', 'advisor']) assert.match(inbox([], [], { ...EN, role }), /Opening a student plan is logged and the student can see it\./)
  const executive = inbox([], [], { ...EN, role: 'executive' })
  assert.match(executive, /The kinds routed to your role are not listed here/); assert.match(executive, /Opening a student plan is logged/)
  assert.match(inbox([], [], ES), /Abrir el plan de un estudiante queda registrado/)
})
