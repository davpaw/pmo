import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toHtml } from '@highered/shared-ui'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { apiRequests } from './api.js'
import { REQUESTS_MESSAGES, requestsText } from './requests-copy.js'
import { KINDS, draftFrom, kindOf, kindsFor, reasonOf } from './requests-model.js'
import { requestsBindings } from './requests-actions.js'

// Step 8.30.2: the student's Requests screen, from the fields the platform sends.
const EN = { role: 'student', actor: { id: 's1', roles: ['student'] }, preferences: { language: 'en-US', locale: 'en-US', timeZone: 'UTC' } }
const ES = { ...EN, preferences: { language: 'es-US', locale: 'es-US', timeZone: 'UTC' } }
const proposal = (extra = {}) => ({
  id: 'p1', status: 'awaiting_approval', revision: 'r1', agentId: 'agent', workUnitIds: ['highered.registration.registration-change'], intent: { goal: 'Drop MATH 120' },
  createdAt: '2026-12-01T15:30:00Z', expiresAt: '2026-12-15T15:30:00Z',
  decision: { outcome: 'needs_approval', requiredApprovals: [{ role: 'registrar', policyId: 'a' }] },
  effects: [{ workUnitId: 'highered.registration.registration-change', kind: 'outbox', notice: 'Approving records this decision and sends it to the registrar to carry out.' }],
  rationale: 'Because.', citations: [], steps: [], ...extra,
})
const screen = (proposals, state = EN) => toHtml(apiRequests.render('proposals', { proposals }, state))

test('every kind names a real, mounted, proposing work unit, and its words exist in both languages with the same keys', () => {
  for (const kind of KINDS) {
    const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === kind.unit)
    assert.ok(unit && unit.effect === 'propose' && unit.api.status === 'mounted', kind.unit)
    for (const key of ['', '.desc', '.who', '.effect', '.ask']) for (const language of Object.keys(REQUESTS_MESSAGES)) assert.ok(REQUESTS_MESSAGES[language][`kind.${kind.id}${key}`], `${language} kind.${kind.id}${key}`)
  }
  assert.equal(new Set(KINDS.map((kind) => kind.unit)).size, KINDS.length)
  assert.deepEqual(Object.keys(REQUESTS_MESSAGES['es-US']).sort(), Object.keys(REQUESTS_MESSAGES['en-US']).sort())
  for (const language of Object.keys(REQUESTS_MESSAGES)) for (const [key, value] of Object.entries(REQUESTS_MESSAGES[language])) assert.ok(value.trim(), `${language} ${key} is empty`)
})

test('the empty state lists each kind the student may start with a plain line and a prefilled ask, and only for a student', () => {
  const out = screen([])
  assert.match(out, /data-requests-empty/); assert.match(out, /You have no change requests yet\./)
  for (const kind of KINDS) {
    assert.match(out, new RegExp(`data-request-kind="${kind.id}"`))
    assert.match(out, new RegExp(`data-action="ask-preset" data-text="${requestsText(EN, `kind.${kind.id}.ask`)}"`))
  }
  assert.doesNotMatch(out, /Try: switch to computer science|No requests yet/)
  const spanish = screen([], ES)
  assert.match(spanish, /Todavía no tiene solicitudes de cambio/); assert.match(spanish, /data-text="Ayúdeme a cambiar mi plan académico"/)
  const staff = screen([], { ...EN, actor: { id: 'a1', roles: ['advisor'] } })
  assert.match(staff, /data-request-kinds="none"/); assert.doesNotMatch(staff, /data-request-kind=/)
  assert.deepEqual(kindsFor({}), [])
})

test('an open request says who decides, when a decision is due and what approval does, from the server fields', () => {
  const out = screen([proposal()])
  assert.match(out, /data-step="sent">Sent Dec 1, 2026, 3:30 PM/)
  assert.match(out, /data-step="with"[^>]*>With the registrar for a decision/)
  assert.match(out, /data-step="due">A decision is due by Dec 15, 2026, 3:30 PM\. The request expires after that\./)
  assert.match(out, /data-request-effect[\s\S]*Approving records this decision and sends it to the registrar to carry out\./)
  assert.doesNotMatch(out, /data-request-reason/)
  assert.match(out, /data-form="api-decision" data-id="p1" data-revision="r1"/)
  assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((item) => item[1]), ['approve', 'reject'])
})

test('where the server sends nothing the card says so and invents nothing', () => {
  const out = screen([proposal({ decision: undefined, expiresAt: undefined, effects: undefined })])
  assert.match(out, /The platform did not name who\./); assert.match(out, /The platform did not state when a reply is expected\./)
  assert.match(out, /The platform did not state what approval changes for this request\./)
  assert.doesNotMatch(out, /A decision is due by/)
})

test('a decided request shows its reason from the record, or points to the full record when the list holds none', () => {
  const declined = proposal({ status: 'rejected', history: [{ status: 'drafted', at: 'x' }, { status: 'rejected', at: '2026-12-03T10:00:00Z', detail: 'Section is closed.' }] })
  const out = screen([declined])
  assert.match(out, /data-step="decided">Declined Dec 3, 2026, 10:00 AM/)
  assert.match(out, /<p data-request-reason>Reason: Section is closed\.<\/p>/)
  const bare = screen([proposal({ status: 'rejected' })])
  assert.match(bare, /data-request-reason="open">The reason is in the full record\. Choose Review current details\./)
  assert.match(screen([proposal({ status: 'approved', approvals: [{ role: 'registrar', rationale: 'Meets policy.', at: '2026-12-02T00:00:00Z' }] })]), /Reason: Meets policy\./)
  assert.deepEqual(reasonOf({}), { text: '', at: null })
  assert.match(screen([proposal({ status: 'approved', approvals: [{ role: 'registrar' }] })]), /Decided by the registrar/)
  assert.deepEqual([...screen([declined]).matchAll(/name="decision"/g)], [])
})

test('the card reads in Spanish, with dates and the list of deciders formatted for the locale', () => {
  const out = screen([proposal({ decision: { requiredApprovals: [{ role: 'registrar' }, { role: 'advisor' }] } })], ES)
  assert.match(out, /Con registro académico y su asesor para una decisión/)
  assert.match(out, /Se espera una decisión antes del 15 dic 2026/)
  assert.match(out, /Esperando una decisión/); assert.match(out, />Aprobar</); assert.match(out, />Rechazar o retirar</)
  assert.match(out, /Revisar los detalles actuales/)
})

test('server text is escaped and an unknown role is shown as held', () => {
  const out = screen([proposal({ intent: { goal: '<img src=x onerror=alert(1)>' }, decision: { requiredApprovals: [{ role: '<b>x</b>' }] }, status: 'rejected', history: [{ status: 'rejected', detail: '<script>1</script>' }], effects: [{ notice: '<i>n</i>' }] })])
  assert.doesNotMatch(out, /<img|<b>x|<script|<i>n/)
})

test('words are classified into a kind, with what is missing and what conflicts, before anything is sent', () => {
  assert.equal(kindOf('drop MATH 120')?.id, 'course'); assert.equal(kindOf('switch to computer science')?.id, 'plan')
  assert.equal(kindOf('I want a payment plan')?.id, 'paymentPlan'); assert.equal(kindOf('I paid late')?.id, undefined)
  assert.equal(kindOf('quiero dar de baja la clase')?.id, 'course'); assert.equal(kindOf('apelar mi beca')?.id, 'aid')
  assert.equal(kindOf('hello'), null)
  const draft = draftFrom('drop my chemistry class', [proposal()], EN)
  assert.equal(draft.kind.id, 'course'); assert.deepEqual(draft.missing, ['course']); assert.deepEqual(draft.conflicts, ['open'])
  assert.deepEqual(draftFrom('drop MATH 120', [proposal({ status: 'rejected' })], EN).conflicts, [])
  assert.equal(draftFrom('drop MATH 120', [], { actor: { roles: ['advisor'] } }).kind, null)
})

const reviewing = (said, state = EN, proposals = []) => toHtml(apiRequests.render('proposals', { proposals }, { ...state, viewState: { requestsUi: { text: said, drafted: true } } }))

test('the draft shows labelled fields and its checks, and the send button comes after them', () => {
  const out = reviewing('drop my chemistry class', EN, [proposal()])
  assert.match(out, /data-request-draft="course"/)
  for (const label of ['Kind of request', 'What changes', 'Effect', 'Who decides']) assert.match(out, new RegExp(`<dt>${label}</dt>`))
  assert.match(out, /data-draft-what>drop my chemistry class</)
  assert.match(out, /data-draft-flag="missing-course">Say which class, for example MATH 120\./)
  assert.match(out, /data-draft-flag="conflict-open">You already have a request of this kind waiting on a decision/)
  assert.ok(out.indexOf('data-draft-checks') < out.indexOf('data-action="requests-send"'))
  assert.match(reviewing('drop MATH 120'), /We found nothing that conflicts with this request\./)
  assert.match(reviewing('hello'), /data-request-draft="unknown"/)
  assert.match(reviewing('drop MATH 120', ES), /Qué cambia/)
  assert.doesNotMatch(screen([]), /data-request-draft=/)
  assert.match(reviewing('<script>x</script> drop MATH 120'), /&lt;script&gt;/)
})

const fakeStore = (ui, extra = {}) => {
  const calls = { ask: [], view: [] }
  return { calls, getState: () => ({ viewState: { requestsUi: ui } }), setViewState: (patch) => { calls.view.push(patch); return { ok: true } }, ask: async (text) => { calls.ask.push(text); return extra.result }, ...extra.store }
}
const formOf = (need) => ({ need })

test('nothing goes to the assistant until the student has reviewed a draft and confirmed it', async () => {
  const OriginalFormData = globalThis.FormData
  globalThis.FormData = class { constructor(form) { this.form = form } get(name) { return this.form[name] } }
  try {
    const first = fakeStore({ text: '', drafted: false })
    requestsBindings.submit['requests-draft'](first, formOf('drop MATH 120'))
    assert.deepEqual(first.calls.ask, []); assert.equal(first.calls.view[0].requestsUi.drafted, true)
    requestsBindings.submit['requests-draft'](first, formOf('   '))
    assert.equal(first.calls.view[1].requestsUi.error, 'needText'); assert.equal(first.calls.view[1].requestsUi.drafted, false)
    requestsBindings.submit['requests-draft'](first, formOf('x'.repeat(300)))
    assert.equal(first.calls.view[2].requestsUi.error, 'tooLong')
    const unconfirmed = fakeStore({ text: 'drop MATH 120', drafted: false })
    assert.deepEqual(await requestsBindings.click['requests-send'](unconfirmed), { ok: false, code: 'NOT_CONFIRMED' }); assert.deepEqual(unconfirmed.calls.ask, [])
    const confirmed = fakeStore({ text: 'drop MATH 120', drafted: true })
    assert.deepEqual(await requestsBindings.click['requests-send'](confirmed), { ok: true })
    assert.deepEqual(confirmed.calls.ask, ['drop MATH 120']); assert.equal(confirmed.calls.view[0].requestsUi.notice.kind, 'sent')
    const refused = fakeStore({ text: 'drop MATH 120', drafted: true }, { result: { ok: false, code: 'BUSY' } })
    assert.deepEqual(await requestsBindings.click['requests-send'](refused), { ok: false, code: 'BUSY' })
    assert.equal(refused.calls.view[0].requestsUi.notice.code, 'BUSY'); assert.equal(refused.calls.view[0].requestsUi.drafted, true)
    const edit = fakeStore({ text: 'drop MATH 120', drafted: true })
    requestsBindings.click['requests-edit'](edit)
    assert.equal(edit.calls.view[0].requestsUi.drafted, false); assert.equal(edit.calls.view[0].requestsUi.text, 'drop MATH 120')
  } finally { globalThis.FormData = OriginalFormData }
})

test('the screen uses tokens only and holds no deployed address or secret', () => {
  for (const file of ['requests-view.js', 'requests-model.js', 'requests-actions.js', 'requests-copy.js']) assert.doesNotMatch(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8'), /#[0-9a-fA-F]{3,8}\b|https?:\/\//, file)
})

// Step 8.30.5: the request text box is the shared themeable field, the kind titles are pills, and the send line is gone.
test('the request box is the shared text field with its label, limit and hint, and the kinds start with pill titles and no who-decides line', async () => {
  const { renderRequestsScreen } = await import('./requests-view.js')
  for (const [language, label, gone] of [['en-US', 'Describe the change in your own words', /You send it, then/], ['es-US', null, /Usted la envía y luego decide/]]) {
    const state = { ...EN, preferences: { ...EN.preferences, language, locale: language } }
    const page = toHtml(renderRequestsScreen({ proposals: [] }, state))
    if (label) assert.match(page, new RegExp(`<label class="ds-field__label" for="requests-need">${label}</label>`))
    assert.match(page, /<label class="ds-field__label" for="requests-need">/)
    assert.match(page, /<textarea class="ds-field__control" id="requests-need" name="need" rows="3" maxlength="\d+" autocomplete="off" aria-describedby="requests-need-hint">/)
    assert.match(page, /<p class="ds-field__hint" id="requests-need-hint">/)
    assert.equal((page.match(/<h4><span class="ds-pill ds-pill--\w+">/g) || []).length, KINDS.length)
    assert.doesNotMatch(page, gone)
  }
})

// Step 8.27.59: Home shows one card of the requests that need the student's attention, and no floating links.
test('Home shows one card for requests that need attention, each opening that request, and no floating links', async () => {
  const { renderAskRequests } = await import('./requests-view.js')
  for (const [language, withText, title] of [['en-US', /With .* for a decision/, 'Needs your attention'], ['es-US', /Con .* para una decisión/, 'Requiere su atención']]) {
    const state = { ...EN, preferences: { ...EN.preferences, language, locale: language } }
    const out = toHtml(renderAskRequests({ proposals: [proposal(), proposal({ id: 'p2', status: 'executed' }), proposal({ id: 'p3', status: 'approved' }), proposal({ id: 'p4', status: 'drafted' })] }, state))
    assert.equal((out.match(/data-home-request="/g) || []).length, 3, 'waiting, approved and a draft; not the executed one')
    assert.ok(out.includes(title)); assert.match(out, withText); assert.match(out, /data-action="api-detail" data-id="p3"/)
    assert.ok(out.indexOf('data-home-request="p3"') < out.indexOf('data-home-request="p1"'), 'what the student must do comes first')
    assert.doesNotMatch(out, /See all my requests|Ver todas mis solicitudes|Start another request|Iniciar otra solicitud|data-request-kind=|data-action="navigate"/)
  }
  assert.equal(renderAskRequests({ proposals: [] }, EN), '', 'nothing pending: no card at all')
  assert.equal(renderAskRequests({ proposals: [proposal({ id: 'p2', status: 'executed' })] }, EN), '')
  assert.equal(renderAskRequests(null, EN), '', 'not read: nothing is claimed')
  const failed = toHtml(renderAskRequests(null, { ...EN, resources: { proposals: { status: 'unavailable' } } }))
  assert.match(failed, /could not be loaded/); assert.doesNotMatch(failed, /data-home-request=/)
})
