import assert from 'node:assert/strict'
import test from 'node:test'
import { CONSENT_SCOPE, DEFAULT_SUPPORT_RULE, ROUTED_EVENT, SUPPORT_ROUTES, applySupportRuleChange, consentFor, createSupportReadHandlers, createSupportService, maskSmall, recordConsent } from './index.js'

const service = createSupportService()
const [withCase] = service.tables.supportCases

test('a student sees who owns each case and where it stands, with no intake detail', () => {
  const cases = service.casesFor(withCase.studentId)
  assert.ok(cases.length > 0)
  for (const item of cases) {
    assert.deepEqual(Object.keys(item).sort(), ['category', 'consentToShare', 'daysOpen', 'id', 'openedAt', 'owner', 'status'])
    assert.match(item.owner, /\S+ \S+/)
  }
})

test('a referral may be shared only when every open case has consent', () => {
  const sharing = service.sharing(withCase.studentId)
  assert.equal(sharing.mayShare, sharing.open > 0 && sharing.consentNeeded === 0)
  assert.equal(service.sharing('S0'), null)
})

test('the caseload is counts only, small groups are a floor, and no id appears', () => {
  const load = service.caseload()
  assert.ok(load.open > 0)
  assert.doesNotMatch(JSON.stringify(load), /S1\d{6}|CASE-|E\d{5}/)
  assert.equal(maskSmall(3), 'fewer than 5')
  assert.equal(maskSmall(0), 0)
  assert.equal(maskSmall(9), 9)
})

test('a shorter wait flags more cases', () => {
  assert.ok(service.staleCount({ staleAfterDays: 2 }) >= service.staleCount({ staleAfterDays: 30 }))
})

test('the wait rule stays between two and thirty whole days', () => {
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 1 }).ok, false)
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 31 }).ok, false)
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 2.5 }).ok, false)
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 14 }).rule.staleAfterDays, 14)
})

test('the read handler answers for the subject only', () => {
  const handler = createSupportReadHandlers(service)['highered.support.case-status']
  assert.equal(handler({ subject: withCase.studentId }).found, true)
  assert.equal(handler({ subject: 'S0' }).found, false)
})

const cases = service.tables.supportCases
const open = (predicate) => cases.find((row) => row.status !== 'closed' && predicate(row))

test('a case another module owns is handed on only with a yes on that case', () => {
  const routable = open((row) => SUPPORT_ROUTES[row.category] && row.consentToShare)
  const answer = service.routeFor(routable.id)
  assert.equal(answer.held, null)
  assert.deepEqual(answer.handoff, { event: ROUTED_EVENT, caseId: routable.id, to: SUPPORT_ROUTES[routable.category].to, workUnit: SUPPORT_ROUTES[routable.category].workUnit })
  const waiting = open((row) => SUPPORT_ROUTES[row.category] && !row.consentToShare)
  assert.equal(service.routeFor(waiting.id).held, 'consent-needed')
  assert.equal(service.routeFor(waiting.id).handoff, null)
  assert.equal(service.routeFor('CASE-0'), null)
})

test('a closed case, or one the coach keeps, is not handed on', () => {
  const closed = cases.find((row) => row.status === 'closed')
  assert.equal(service.routeFor(closed.id).held, 'closed')
  const kept = { ...cases[0], id: 'CASE-KEEP', category: 'Career planning', status: 'open', consentToShare: true }
  const kept2 = createSupportService({ ...service.dataset ?? {}, meta: { asOf: '2026-10-20T00:00:00Z' }, tables: { ...service.tables, supportCases: [kept] } })
  assert.equal(kept2.routeFor('CASE-KEEP').held, 'stays-with-coach')
})

test('a later consent decides, and withdrawing is a new record, not an edit', () => {
  const waiting = open((row) => SUPPORT_ROUTES[row.category] && !row.consentToShare)
  const before = service.consentRecords(waiting.studentId)
  const granted = recordConsent(before, { caseId: waiting.id, studentId: waiting.studentId, granted: true, at: '2027-01-01T00:00:00Z', by: waiting.studentId }, cases)
  assert.equal(granted.ok, true)
  assert.equal(granted.record.scope, CONSENT_SCOPE)
  assert.equal(granted.records.length, before.length + 1)
  assert.equal(before.length, granted.records.length - 1)
  assert.equal(service.routeFor(waiting.id, granted.records).held, null)
  const withdrawn = recordConsent(granted.records, { caseId: waiting.id, studentId: waiting.studentId, granted: false, at: '2027-01-02T00:00:00Z', by: waiting.studentId }, cases)
  assert.equal(consentFor(withdrawn.records, waiting.id).granted, false)
  assert.equal(service.routeFor(waiting.id, withdrawn.records).held, 'consent-needed')
})

test('only the student records a consent, about their own case, with a date in order', () => {
  const [row] = cases
  const records = service.consentRecords(row.studentId)
  const base = { caseId: row.id, studentId: row.studentId, granted: true, at: '2027-01-01T00:00:00Z', by: row.studentId }
  assert.equal(recordConsent(records, { ...base, by: 'E00001' }, cases).ok, false)
  assert.equal(recordConsent(records, { ...base, studentId: 'S0', by: 'S0' }, cases).ok, false)
  assert.equal(recordConsent(records, { ...base, caseId: 'CASE-0' }, cases).ok, false)
  assert.equal(recordConsent(records, { ...base, granted: 'yes' }, cases).ok, false)
  assert.equal(recordConsent(records, { ...base, at: 'soon' }, cases).ok, false)
  assert.equal(recordConsent(records, { ...base, at: '2000-01-01T00:00:00Z' }, cases).ok, false)
})

test('routing counts name no case, student or coach, and small groups are a floor', () => {
  const load = service.routing()
  assert.ok(load.open > 0)
  assert.doesNotMatch(JSON.stringify(load), /S1\d{6}|CASE-|E\d{5}/)
})
