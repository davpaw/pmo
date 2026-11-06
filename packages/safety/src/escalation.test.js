import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { DEFAULT_DISCLOSURE_RULE, DEFAULT_SAFETY_RULE, EMERGENCY_GUIDANCE, applyDisclosureRuleChange, applySafetyRuleChange, createSafetyBrief, createSafetyReadHandlers, createSafetyService, decideDisclosure, disclosedView, guidanceFor, linkReport, maskSmallSafety, reportStatusFor, requestDisclosure } from './index.js'

const safetyBrief = createSafetyBrief()

test('the brief is counts only: no incident, category, building or person appears', () => {
  const text = JSON.stringify(safetyBrief.brief())
  assert.doesNotMatch(text, /SIM-|E\d{5}|S1\d{6}|Slip|fall|building/i)
  assert.ok(safetyBrief.brief().open > 0)
  assert.equal(maskSmallSafety(4), 'fewer than 5')
  assert.equal(maskSmallSafety(0), 0)
})

test('a shorter escalation window escalates at least as many follow-ups', () => {
  assert.ok(safetyBrief.escalatedCount({ escalateAfterHours: 1 }) >= safetyBrief.escalatedCount({ escalateAfterHours: 72 }))
})

test('the escalation window stays between one and seventy-two whole hours', () => {
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 0 }).ok, false)
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 73 }).ok, false)
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 2.5 }).ok, false)
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 12 }).rule.escalateAfterHours, 12)
})

test('the brief goes to responders only; guidance is open and says it is illustrative', () => {
  const handlers = createSafetyReadHandlers()
  assert.ok(handlers['highered.safety.incident-status']({ actor: { roles: ['safety-responder'] } }).open > 0)
  const other = handlers['highered.safety.incident-status']({ actor: { roles: ['student'] } })
  assert.equal(other.found, false)
  assert.equal(other.open, undefined)
  assert.equal(handlers['highered.safety.emergency-guidance']({}), EMERGENCY_GUIDANCE)
  assert.match(EMERGENCY_GUIDANCE.notice, /Illustrative/)
})

const at = '2026-10-20T00:00:00Z'
const ask = (over) => requestDisclosure({ incidentId: 'I1', to: 'counseling', reason: 'Student asked for support', requestedBy: 'E1', at, ...over })
const lead = { approver: 'E9', approverRoles: ['safety-lead'], decision: 'approve', at }

test('a disclosure request names the incident, a listed recipient, a reason and who is asking', () => {
  assert.equal(ask().ok, true)
  assert.deepEqual(ask().request.fields, ['severity', 'status'])
  assert.equal(ask({ to: 'newspaper' }).ok, false)
  assert.equal(ask({ reason: '  ' }).ok, false)
  assert.equal(ask({ incidentId: '' }).ok, false)
  assert.equal(ask({ requestedBy: '' }).ok, false)
  assert.equal(ask({ at: 'soon' }).ok, false)
})

test('only a named safety lead who is not the requester or the recipient approves, and it expires', () => {
  const { request } = ask()
  const approved = decideDisclosure(request, lead)
  assert.equal(approved.ok, true)
  assert.equal(approved.request.expiresAt, '2026-10-23T00:00:00.000Z')
  assert.equal(request.status, 'requested')
  assert.equal(decideDisclosure(request, { ...lead, approver: 'E1' }).ok, false)
  assert.equal(decideDisclosure(request, { ...lead, approver: 'counseling' }).ok, false)
  assert.equal(decideDisclosure(request, { ...lead, approver: '' }).ok, false)
  assert.equal(decideDisclosure(request, { ...lead, approverRoles: ['safety-responder'] }).ok, false)
  assert.equal(decideDisclosure(request, { ...lead, decision: 'maybe' }).ok, false)
  assert.equal(decideDisclosure(approved.request, lead).ok, false)
  assert.equal(decideDisclosure(request, { ...lead, decision: 'deny' }).request.expiresAt, undefined)
  assert.equal(decideDisclosure(request, lead, { validHours: 1 }).request.expiresAt, '2026-10-20T01:00:00.000Z')
})

test('an approved disclosure shows only the listed fields, only while it lasts, and only for its incident', () => {
  const incident = { id: 'I1', severity: 'high', status: 'open', responderId: 'E5', followUpDueAt: at, category: 'theft', building: 'Hall' }
  const { request } = decideDisclosure(ask().request, lead)
  assert.deepEqual(disclosedView(request, incident, '2026-10-21T00:00:00Z'), { severity: 'high', status: 'open' })
  assert.equal(disclosedView(request, incident, '2026-10-23T00:00:00Z'), null)
  assert.equal(disclosedView(request, { ...incident, id: 'I2' }, '2026-10-21T00:00:00Z'), null)
  assert.equal(disclosedView(ask().request, incident, '2026-10-21T00:00:00Z'), null)
  assert.equal(disclosedView(decideDisclosure(ask().request, { ...lead, decision: 'deny' }).request, incident, '2026-10-21T00:00:00Z'), null)
})

test('the disclosure window stays inside its limits', () => {
  assert.equal(applyDisclosureRuleChange(DEFAULT_DISCLOSURE_RULE, { validHours: 0 }).ok, false)
  assert.equal(applyDisclosureRuleChange(DEFAULT_DISCLOSURE_RULE, { validHours: 169 }).ok, false)
  assert.equal(applyDisclosureRuleChange(DEFAULT_DISCLOSURE_RULE, { validHours: 24 }).rule.validHours, 24)
})

test('a student is told what became of their own report, in plain words and nothing more', () => {
  const service = createSafetyService()
  const [open] = service.tables.incidents.filter((item) => !['closed', 'resolved'].includes(item.status) && item.responderId)
  const [done] = service.tables.incidents.filter((item) => ['closed', 'resolved'].includes(item.status))
  const links = [open, done].filter(Boolean).map((item) => linkReport({ incidentId: item.id, reporterId: 'S1', at }).link).concat(linkReport({ incidentId: 'NOPE', reporterId: 'S1', at }).link, linkReport({ incidentId: open.id, reporterId: 'S2', at }).link)
  const own = reportStatusFor(links, service.tables.incidents, 'S1')
  assert.equal(own.length, links.length - 1)
  assert.equal(own[0].status, 'being-looked-at')
  assert.equal(own.at(-1).status, 'received')
  if (done) assert.equal(own[1].status, 'resolved')
  assert.doesNotMatch(JSON.stringify(own), /severity|responderId|E\d{5}|category/)
  assert.deepEqual(reportStatusFor(links, service.tables.incidents, 'S9'), [])
  assert.equal(linkReport({ incidentId: 'I1', at }).ok, false)
})

test('the handler tells a reporter about their own reports only, and everyone else what it said before', () => {
  const service = createSafetyService()
  const [open] = service.tables.incidents.filter((item) => item.responderId)
  const reportLinks = [linkReport({ incidentId: open.id, reporterId: 'S1', at }).link]
  const handler = createSafetyReadHandlers(service, undefined, { reportLinks })['highered.safety.incident-status']
  assert.equal(handler({ actor: { id: 'S1', roles: ['student'] }, subject: 'S1' }).found, true)
  assert.equal(handler({ actor: { id: 'S2', roles: ['student'] }, subject: 'S1' }).found, false)
  assert.equal(handler({ actor: { id: 'S2', roles: ['student'] }, subject: 'S2' }).found, false)
  assert.ok(handler({ actor: { roles: ['safety-responder'] } }).open > 0)
})

test('guidance adds the building shelter and the alerts in force, and is the fixed text without them', () => {
  const sources = { shelters: [{ buildingId: 'B1', name: 'Lower level lounge', where: 'Take the east stairs' }], alerts: [
    { id: 'A1', message: 'Severe weather', startsAt: '2026-10-20T00:00:00Z', endsAt: '2026-10-21T00:00:00Z' },
    { id: 'A2', message: 'Gas smell in Hall B1', startsAt: '2026-10-20T00:00:00Z', endsAt: '2026-10-21T00:00:00Z', buildingIds: ['B1'] },
    { id: 'A3', message: 'Other hall', startsAt: '2026-10-20T00:00:00Z', endsAt: '2026-10-21T00:00:00Z', buildingIds: ['B2'] },
    { id: 'A4', message: 'Ended', startsAt: '2026-10-01T00:00:00Z', endsAt: '2026-10-02T00:00:00Z' },
  ] }
  const here = guidanceFor({ buildingId: 'B1', at: '2026-10-20T12:00:00Z' }, sources)
  assert.deepEqual(here.alerts.map((alert) => [alert.id, alert.scope]), [['A1', 'campus'], ['A2', 'building']])
  assert.equal(here.shelter.name, 'Lower level lounge')
  assert.deepEqual(here.steps, EMERGENCY_GUIDANCE.steps)
  const elsewhere = guidanceFor({ at: '2026-10-20T12:00:00Z' }, sources)
  assert.deepEqual(elsewhere.alerts.map((alert) => alert.id), ['A1'])
  assert.equal(elsewhere.shelter, undefined)
  assert.deepEqual(guidanceFor({ buildingId: 'B1' }, sources).alerts, [])
  assert.deepEqual(guidanceFor({ buildingId: 'B1', at: '2026-10-20T12:00:00Z' }).alerts, [])
})

test('the guidance handler uses the sources it is given and the fixed text when it has none', () => {
  const sources = { shelters: [{ buildingId: 'B1', name: 'Lounge' }], alerts: [] }
  const service = createSafetyService()
  const handler = createSafetyReadHandlers(service, undefined, { guidanceSources: sources })['highered.safety.emergency-guidance']
  assert.equal(handler({ query: { building: 'B1' } }).shelter.name, 'Lounge')
  assert.equal(handler({ query: {} }).shelter, undefined)
  assert.equal(createSafetyReadHandlers()['highered.safety.emergency-guidance']({ query: { building: 'B1' } }), EMERGENCY_GUIDANCE)
})

const safetyData = defaultDataset()
const safetyHandlers = (extra) => createSafetyReadHandlers(createSafetyService({ ...safetyData, tables: { ...safetyData.tables, ...extra } }))
const DISCLOSURES = 'highered.safety.disclosure-requests'

test('disclosure requests are read by the safety team only, hold no reason text, and say so when none are recorded', () => {
  assert.deepEqual(createSafetyReadHandlers()[DISCLOSURES].roles, ['safety-lead', 'safety-responder'])
  assert.equal(createSafetyReadHandlers()[DISCLOSURES].run().found, false)
  const asOf = safetyData.meta.asOf
  const later = new Date(Date.parse(asOf) + 3600000).toISOString()
  const earlier = new Date(Date.parse(asOf) - 3600000).toISOString()
  const answer = safetyHandlers({ disclosureRequests: [
    { incidentId: 'I1', to: 'counseling', reason: 'private reason text', requestedBy: 'E1', requestedAt: earlier, status: 'approved', fields: ['severity', 'status'], expiresAt: later },
    { incidentId: 'I2', to: 'conduct-office', reason: 'another private reason', requestedBy: 'E1', requestedAt: earlier, status: 'approved', fields: ['severity'], expiresAt: earlier },
    { incidentId: 'I3', to: 'counseling', reason: 'x', requestedBy: 'E2', requestedAt: earlier, status: 'requested', fields: ['severity', 'status'] },
  ] })[DISCLOSURES].run()
  assert.equal(answer.found, true)
  assert.deepEqual(answer.byStatus, { approved: 2, requested: 1 })
  assert.deepEqual(answer.requests.map((item) => item.active), [true, false, undefined])
  assert.doesNotMatch(JSON.stringify(answer), /private reason|requestedBy|E1|E2/)
})

test('a student sees the plain status of their own linked report from the recorded links, and nothing else', () => {
  const [incident] = safetyData.tables.incidents
  const handlers = safetyHandlers({ incidentReportLinks: [{ id: 'L1', incidentId: incident.id, reporterId: 'S1', filedAt: safetyData.meta.asOf }] })
  const own = handlers['highered.safety.incident-status']({ actor: { id: 'S1', roles: ['student'] }, subject: 'S1' })
  assert.equal(own.found, true)
  assert.deepEqual(Object.keys(own.reports[0]).sort(), ['filedAt', 'message', 'reportId', 'status'])
  assert.equal(handlers['highered.safety.incident-status']({ actor: { id: 'S2', roles: ['student'] }, subject: 'S1' }).found, false)
  assert.equal(handlers['highered.safety.incident-status']({ actor: { id: 'S2', roles: ['student'] }, subject: 'S2' }).found, false)
})
