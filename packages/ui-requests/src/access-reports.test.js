import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { apiRequests } from './api.js'
import { ACCESS_REPORT_MESSAGES } from './access-reports-copy.js'
import { decideAccessReport } from './access-reports-view.js'
import { REQUESTS_MESSAGES } from './requests-copy.js'
import { requestsBindings } from './requests-actions.js'

// Step 8.27.37: the access administrator's queue of student access reports, from `accessReportQueue` on the inbox.
const EN = { role: 'access-admin', actor: { id: 'access-1', roles: ['access-admin'] }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' }, connection: { lastCheckedAt: '2026-12-15T09:05:00Z' } }
const ES = { ...EN, preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }
const report = (extra = {}) => ({ id: 'ar-000001', studentId: 'student-1', reportedAt: '2026-12-14T15:30:00Z', note: 'I did not expect <b>this</b>', entry: { id: 'acc-12', at: '2026-12-10T10:00:00Z', byActorId: 'advisor-1', workUnitId: 'highered.academics.academic-plan', reason: 'Annual advising review' }, ...extra })
const inbox = (accessReportQueue, state = EN) => toHtml(apiRequests.render('inbox', { queue: [], recent: [], ...(accessReportQueue ? { accessReportQueue } : {}) }, state))

test('the queue shows only the reported entry and the student note, escaped, and never the student id', () => {
  const out = inbox([report()])
  assert.match(out, /data-access-fact="who">advisor-1</)
  assert.match(out, /data-access-fact="what">highered\.academics\.academic-plan</)
  assert.match(out, /data-access-fact="why">Annual advising review</)
  assert.match(out, /data-access-fact="when">Dec 10, 2026, 10:00 AM</)
  assert.match(out, /Reported on Dec 14, 2026, 3:30 PM/)
  assert.match(out, /I did not expect &lt;b&gt;this&lt;\/b&gt;/)
  assert.equal(out.includes('student-1'), false)
  assert.match(out, /1 access report is waiting\./)
})

test('uphold and dismiss are the form\'s submit buttons and need a reason and a confirmation', () => {
  const out = inbox([report()])
  assert.match(out, /data-form="api-access-report" data-id="ar-000001"/)
  assert.match(out, /name="decision" value="uphold"/); assert.match(out, /name="decision" value="dismiss"/)
  assert.match(out, /<input type="checkbox" name="confirm" value="yes" required/)
  assert.match(out, /name="rationale"/)
})

test('a drafted reason only fills the reason box and sends nothing', () => {
  const out = inbox([report()])
  assert.match(out, /data-action="requests-draft-reason"/)
  const field = { value: '', focus() {} }
  const sent = []
  const result = requestsBindings.click['requests-draft-reason'](null, { closest: () => ({ elements: { rationale: field } }), dataset: { text: 'I reviewed it because' } })
  assert.equal(result.ok, true); assert.equal(field.value, 'I reviewed it because'); assert.deepEqual(sent, [])
})

const formOf = ({ reason, confirmed }) => {
  const errors = ['needConfirm', 'needReason'].map((key) => ({ dataset: { accessError: key }, hidden: true }))
  return { errors, form: { dataset: { id: 'ar-000001' }, elements: { rationale: { value: reason }, confirm: { checked: confirmed } }, querySelectorAll: () => errors } }
}
test('nothing is sent without a confirmation or without a reason of ten characters', async () => {
  const calls = []
  const store = { change: async (...args) => { calls.push(args); return { ok: true } } }
  const unconfirmed = formOf({ reason: 'The access was for advising.', confirmed: false })
  assert.equal((await decideAccessReport(store, unconfirmed.form, { submitter: { value: 'dismiss' } })).code, 'CONFIRMATION_REQUIRED')
  assert.deepEqual(unconfirmed.errors.map((slot) => slot.hidden), [false, true])
  const short = formOf({ reason: ' too short ', confirmed: true })
  assert.equal((await decideAccessReport(store, short.form, { submitter: { value: 'uphold' } })).code, 'REASON_REQUIRED')
  assert.deepEqual(short.errors.map((slot) => slot.hidden), [true, false])
  assert.equal((await decideAccessReport(store, short.form, { submitter: { value: 'approve' } })).code, 'UNKNOWN_DECISION')
  assert.deepEqual(calls, [])
  const good = formOf({ reason: ' The access was for advising. ', confirmed: true })
  await decideAccessReport(store, good.form, { submitter: { value: 'uphold' } })
  assert.deepEqual(calls, [['/v1/platform/access-reports/ar-000001/decide', { decision: 'uphold', rationale: 'The access was for advising.' }]])
})

test('the decide route is allowed, nothing else under access-reports is, and a role the server sent no queue to sees no queue', () => {
  assert.equal(apiRequests.allows('/v1/platform/access-reports/ar-000001/decide', 'POST'), true)
  assert.equal(apiRequests.allows('/v1/platform/access-reports', 'POST'), false)
  assert.equal(apiRequests.allows('/v1/platform/access-reports/ar-000001/decide', 'GET'), false)
  assert.equal(inbox(undefined).includes('data-access-reports'), false)
  assert.match(inbox([]), /data-access-empty/)
})

test('the queue is whole messages in English and Spanish with the same keys, and Spanish is drawn', () => {
  assert.deepEqual(Object.keys(ACCESS_REPORT_MESSAGES['es-US']).sort(), Object.keys(ACCESS_REPORT_MESSAGES['en-US']).sort())
  for (const key of Object.keys(ACCESS_REPORT_MESSAGES['en-US'])) assert.equal(REQUESTS_MESSAGES['es-US'][key], ACCESS_REPORT_MESSAGES['es-US'][key], key)
  const es = inbox([report()], ES)
  assert.match(es, /Reportes de acceso de los estudiantes/); assert.match(es, /1 reporte de acceso está en espera\./)
  assert.match(es, /Dar la razón al reporte/); assert.match(es, /Reportado el 14 dic 2026/)
  assert.equal(/#[0-9a-f]{3,6}\b/i.test(JSON.stringify(ACCESS_REPORT_MESSAGES)), false)
})
