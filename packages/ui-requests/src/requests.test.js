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
// One request opened, as the detail view draws it (8.10.15: the list holds one line and one action per request).
const opened = (item, state = EN) => toHtml(apiRequests.render('detail', { proposal: item }, state))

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
  assert.match(out, /data-requests-empty/); assert.match(out, /You have no requests yet\./)
  for (const kind of KINDS) {
    assert.match(out, new RegExp(`data-request-kind="${kind.id}"`))
    assert.match(out, new RegExp(`data-action="ask-preset" data-text="${requestsText(EN, `kind.${kind.id}.ask`)}"`))
  }
  assert.doesNotMatch(out, /Try: switch to computer science|No requests yet/)
  const spanish = screen([], ES)
  assert.match(spanish, /Todavía no tiene solicitudes\./); assert.match(spanish, /data-text="Ayúdeme a cambiar mi plan académico"/)
  const staff = screen([], { ...EN, actor: { id: 'a1', roles: ['advisor'] } })
  assert.match(staff, /data-request-kinds="none"/); assert.doesNotMatch(staff, /data-request-kind=/)
  assert.deepEqual(kindsFor({}), [])
})

test('an open request says who decides, when a decision is due and what approval does, from the server fields', () => {
  const out = opened(proposal())
  assert.match(out, /data-step="sent">Sent Dec 1, 2026, 3:30 PM/)
  assert.match(out, /data-step="with"[^>]*>With the registrar for a decision/)
  assert.match(out, /data-step="due">A decision is due by Dec 15, 2026, 3:30 PM\. The request expires after that\./)
  assert.match(out, /data-request-effect[\s\S]*Approving records this decision and sends it to the registrar to carry out\./)
  assert.doesNotMatch(out, /data-request-reason/)
  assert.match(out, /data-form="api-decision" data-id="p1" data-revision="r1"/)
  assert.deepEqual([...out.matchAll(/name="decision" value="([a-z]+)"/g)].map((item) => item[1]), ['approve', 'reject'])
})

test('where the server sends nothing the card says so and invents nothing', () => {
  const out = opened(proposal({ decision: undefined, expiresAt: undefined, effects: undefined }))
  assert.match(out, /The platform did not name who\./); assert.match(out, /The platform did not state when a reply is expected\./)
  assert.match(out, /The platform did not state what approval changes for this request\./)
  assert.doesNotMatch(out, /A decision is due by/)
})

test('a decided request shows its reason from the record, or points to the full record when the list holds none', () => {
  const declined = proposal({ status: 'rejected', history: [{ status: 'drafted', at: 'x' }, { status: 'rejected', at: '2026-12-03T10:00:00Z', detail: 'Section is closed.' }] })
  const out = opened(declined)
  assert.match(out, /data-step="decided">Declined Dec 3, 2026, 10:00 AM/)
  assert.match(out, /<p data-request-reason>Reason: Section is closed\.<\/p>/)
  const bare = opened(proposal({ status: 'rejected' }))
  assert.match(bare, /data-request-reason="open">The reason is in the full record\. Choose Review current details\./)
  assert.match(opened(proposal({ status: 'approved', approvals: [{ role: 'registrar', rationale: 'Meets policy.', at: '2026-12-02T00:00:00Z' }] })), /Reason: Meets policy\./)
  assert.deepEqual(reasonOf({}), { text: '', at: null })
  assert.match(opened(proposal({ status: 'approved', approvals: [{ role: 'registrar' }] })), /Decided by the registrar/)
  assert.deepEqual([...opened(declined).matchAll(/name="decision"/g)], [])
})

test('the card reads in Spanish, with dates and the list of deciders formatted for the locale', () => {
  const out = opened(proposal({ decision: { requiredApprovals: [{ role: 'registrar' }, { role: 'advisor' }] } }), ES)
  assert.match(out, /Con registro académico y su asesor para una decisión/)
  assert.match(out, /Se espera una decisión antes del 15 dic 2026/)
  assert.match(out, /Esperando una decisión/); assert.match(out, />Aprobar</); assert.match(out, />Rechazar o retirar</)
  assert.match(out, /Revisar los detalles actuales/)
})

test('server text is escaped and an unknown role is shown as held', () => {
  const out = opened(proposal({ intent: { goal: '<img src=x onerror=alert(1)>' }, decision: { requiredApprovals: [{ role: '<b>x</b>' }] }, status: 'rejected', history: [{ status: 'rejected', detail: '<script>1</script>' }], effects: [{ notice: '<i>n</i>' }] }))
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
    assert.equal((page.match(/data-request-kind="/g) || []).length, KINDS.length, 'one row of pills, one per kind')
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

// Step 8.10.15: one list grouped by what the student must do, one way to start a request, and record details only in debug or UAT mode.
const mixed = () => [proposal({ id: 'aaaa1111', status: 'approved' }), proposal({ id: 'bbbb2222', status: 'drafted' }), proposal({ id: 'cccc3333' }), proposal({ id: 'dddd4444', status: 'executed', history: [{ status: 'executed', at: '2026-12-12T10:00:00Z' }] }), proposal({ id: 'eeee5555', status: 'rejected', history: [{ status: 'rejected', at: '2026-12-03T10:00:00Z' }] })]

test('requests are grouped by what the student must do, each one card with one status, one line, a reference and one action', () => {
  const out = screen(mixed())
  const group = (name) => out.slice(out.indexOf(`data-requests-group="${name}"`)).split('</section>')[0]
  assert.deepEqual([...out.matchAll(/data-requests-group="(\w+)"/g)].map((item) => item[1]), ['needs', 'waiting', 'done'])
  assert.match(group('needs'), /data-request="aaaa1111"/); assert.match(group('needs'), /data-request="bbbb2222"/); assert.doesNotMatch(group('needs'), /cccc3333/)
  assert.match(group('waiting'), /data-request="cccc3333"/)
  assert.match(group('done'), /data-request="dddd4444"/); assert.match(group('done'), /data-request="eeee5555"/)
  assert.match(group('needs'), /Approved\. Confirm it to finish\./); assert.match(group('needs'), />Confirm it</); assert.match(group('needs'), />Finish it</)
  assert.match(group('waiting'), /With the registrar · Decision due Dec 15, 2026, 3:30 PM/)
  assert.match(group('done'), /Done Dec 12, 2026, 10:00 AM/); assert.match(group('done'), /Declined Dec 3, 2026, 10:00 AM/)
  for (const id of ['aaaa1111', 'cccc3333', 'eeee5555']) {
    const card = out.slice(out.indexOf(`data-request="${id}"`)).split('</li>')[0]
    assert.equal((card.match(/data-action="api-detail"/g) || []).length, 1, 'one action opens the request')
    assert.equal((card.match(/ds-pill /g) || []).length, 1, 'one status')
  }
  assert.match(out, /R-AAAA11/); assert.match(out, /data-action="copy-runtime-id" data-text="R-AAAA11"/)
  assert.doesNotMatch(out, /name="decision"|data-request-timeline|data-request-effect/, 'the decision form and timeline are in the opened request')
})

test('starting a request is one card with one row of pills, and the separate Start another request area is gone', () => {
  const out = screen(mixed())
  assert.equal((out.match(/data-requests-start/g) || []).length, 1)
  assert.equal((out.match(/data-request-kinds/g) || []).length, 1)
  assert.doesNotMatch(out, /Start another request|data-requests-more|Waiting on a decision/)
  assert.ok(out.indexOf('data-requests-start') < out.indexOf('data-requests-group'))
})

test('no record field name shows by default; with the debug or UAT switch on the details appear, with it off they are not in the page', () => {
  const item = proposal({ id: 'p9', agentId: 'student-assistant', intentId: 'int-77f2' })
  for (const html of [screen([item]), opened(item)]) assert.doesNotMatch(html, /schemaVersion|intentId|agentId|workUnitId|Request, policy and audit details|int-77f2/)
  for (const runtime of [{ debugMode: true }, { uatMode: true }]) {
    const on = opened(item, { ...EN, runtime })
    assert.match(on, /Request, policy and audit details/); assert.match(on, /int-77f2/)
  }
  assert.doesNotMatch(opened(item, { ...EN, runtime: { debugMode: false, uatMode: false } }), /Request, policy and audit details/)
  assert.match(opened(item), /data-request-ref/, 'a copyable reference is always shown')
})

test('the list reads in Spanish with its dates and statuses', () => {
  const out = screen(mixed(), ES)
  for (const word of ['Iniciar una solicitud', 'Necesita su acción', 'Esperando una decisión', 'Hechas', 'Confirmar', 'Terminar', 'Referencia', 'Copiar']) assert.ok(out.includes(word), word)
  assert.match(out, /Con registro académico · Decisión para el 15 dic 2026/)
  assert.match(out, /Hecha el 12 dic 2026/); assert.match(out, /Rechazada el 3 dic 2026/)
})

test('an empty list says so and still starts a request; list text is escaped', () => {
  assert.match(screen([]), /You have no requests yet\. Choose one above to start\./)
  assert.doesNotMatch(screen([proposal({ intent: { goal: '<img src=x onerror=alert(1)>' } })]), /<img/)
})

// Step 8.10.17: the pills are the request types the college recorded, in the student's language, with the built-in kinds kept until the platform serves them.
const words = (title, example) => ({ 'en-US': { title, ...(example ? { example } : {}) }, 'es-US': { title: `${title} (es)`, ...(example ? { example: `${example} (es)` } : {}) } })
const DINNER = { id: 'dinner', kind: 'ask', source: 'dining.menu', words: words("What's for dinner", 'What is for dinner?') }
const ROOM = { id: 'room-issue', kind: 'ticket', office: 'residence-life', words: words('Room issue') }
const HOUSING = { id: 'housing', kind: 'change', source: 'highered.housing.housing-preference', words: words('Housing') }
const CUSTOM = { id: 'parking', kind: 'change', source: 'highered.admissions.interview', words: words('Parking pass') }
const RETIRED = { id: 'it-help', kind: 'ticket', office: 'it', status: 'retired', retiredAt: '2026-12-20', words: words('IT help desk') }
const withTypes = (types, state = EN) => ({ ...state, resources: { 'request-types': { status: 'loaded', data: { types } } } })
const pillsOf = (state) => toHtml(apiRequests.render('proposals', { proposals: [] }, state))

test('until the platform serves the types, today\'s governed kinds stay as change pills; a student sees them and nobody else does', async () => {
  const { pillsFor } = await import('./requests-model.js')
  const built = pillsFor(EN)
  assert.equal(built.source, 'built-in'); assert.deepEqual(built.pills.map((pill) => pill.id), KINDS.map((kind) => kind.id)); assert.ok(built.pills.every((pill) => pill.kind === 'change'))
  assert.deepEqual(pillsFor({ ...EN, actor: { id: 'a1', roles: ['advisor'] } }), { source: 'none', pills: [] })
  assert.equal(pillsFor({ ...EN, resources: { 'request-types': { status: 'unavailable' } } }).source, 'built-in', 'a failed read keeps the built-in kinds')
  assert.equal(pillsFor({ ...EN, resources: { 'request-types': { status: 'loaded', data: { not: 'a list' } } } }).source, 'built-in')
})

test('once read, exactly the college\'s active types are the pills, in its order, and a retired or invalid type is never shown', async () => {
  const { pillsFor } = await import('./requests-model.js')
  const { source, pills } = pillsFor(withTypes([DINNER, RETIRED, ROOM, { id: 'bad', kind: 'ticket' }, HOUSING]))
  assert.equal(source, 'college'); assert.deepEqual(pills.map((pill) => [pill.id, pill.kind]), [['dinner', 'ask'], ['room-issue', 'ticket'], ['housing', 'change']])
  assert.equal(pills[0].text, 'What is for dinner?', 'an ask fills the assistant with its example'); assert.equal(pills[1].text, 'Room issue')
  assert.equal(pills[2].builtInId, 'housing', 'a change on a governed unit the screen already starts keeps its drafting')
  assert.equal(pillsFor(withTypes([CUSTOM])).pills[0].builtIn, false)
  assert.deepEqual(pillsFor(withTypes([], EN)).pills, [])
  assert.deepEqual(pillsFor({ ...withTypes([DINNER]), actor: { id: 'a1', roles: ['advisor'] } }), { source: 'none', pills: [] })
})

test('the row shows the three kinds with their tags and legend, in the student\'s language', () => {
  const out = pillsOf(withTypes([DINNER, ROOM, HOUSING, RETIRED]))
  assert.equal((out.match(/data-request-kind-type="/g) || []).length, 3)
  assert.deepEqual([...out.matchAll(/data-request-kind-type="(\w+)"/g)].map((item) => item[1]), ['ask', 'ticket', 'change'])
  assert.match(out, /What&#39;s for dinner|What's for dinner/); assert.match(out, /· Answer/); assert.match(out, /· Ticket/); assert.match(out, /· Change/)
  assert.match(out, /Answer: you get it at once\. Ticket: goes to the office that owns it\. Change: a person decides\./)
  assert.match(out, /You can say the same words to the assistant: “What is for dinner\?”/)
  assert.match(out, /data-action="ask-answer" data-id="dinner"/)
  assert.doesNotMatch(out, /IT help desk/)
  const spanish = pillsOf(withTypes([DINNER, ROOM, HOUSING], ES))
  assert.match(spanish, /Room issue \(es\)/); assert.match(spanish, /· Respuesta/); assert.match(spanish, /Respuesta: al instante\./)
})

test('with no type recorded the row says so and nothing is made up; the built-in row has no legend', () => {
  const none = pillsOf(withTypes([]))
  assert.match(none, /data-request-kinds="none-recorded"/); assert.match(none, /Your college has not set up any request types yet\. Nothing can be started here\./)
  assert.doesNotMatch(none, /data-request-kind="/)
  assert.match(pillsOf(withTypes([], ES)), /Su universidad aún no ha configurado tipos de solicitud/)
  assert.doesNotMatch(pillsOf(EN), /data-request-legend/)
  assert.match(pillsOf(EN), /data-request-kinds="built-in"/)
})

test('a type\'s words are escaped, and a missing language falls back to English', () => {
  const out = pillsOf(withTypes([{ ...ROOM, id: 'room-issue', words: { 'en-US': { title: '<img src=x onerror=alert(1)>' }, 'es-US': { title: 'Cuarto' } } }]))
  assert.doesNotMatch(out, /<img/)
  const fr = pillsOf(withTypes([ROOM], { ...EN, preferences: { ...EN.preferences, language: 'fr-FR', locale: 'fr-FR' } }))
  assert.match(fr, /Room issue/)
})

// Step 8.10.18: an ask is answered at once from its source; its pill and its words read it, and nothing is drafted or created.
const answerOf = (extra, state = withTypes([DINNER])) => toHtml(apiRequests.render('detail', { answer: { typeId: 'dinner', source: { id: 'dining.menu', kind: 'feed', reference: 'DINING_FEED_REF' }, outcome: 'answered', readAt: '2026-12-20T17:42:00.000Z', ...extra } }, state))
test('an ask pill reads the answer and does not fill the draft; the read path is allowed and no other', async () => {
  assert.match(pillsOf(withTypes([DINNER])), /data-action="ask-answer"[^>]*data-id="dinner"|data-id="dinner"[^>]*data-action="ask-answer"/)
  assert.doesNotMatch(pillsOf(withTypes([DINNER])), /data-action="ask-preset"/)
  assert.equal(apiRequests.allows('/v1/platform/ask-answers/dinner', 'GET'), true)
  assert.equal(apiRequests.allows('/v1/platform/ask-answers/dinner', 'POST'), false)
  assert.equal(apiRequests.allows('/v1/platform/ask-answers/../x', 'GET'), false)
  const loaded = []
  await requestsBindings.click['ask-answer']({ loadDetail: (path) => loaded.push(path) }, { dataset: { id: 'dinner' } })
  assert.deepEqual(loaded, ['/v1/platform/ask-answers/dinner'])
})

test('the words of an ask are answered at once, ignoring case and punctuation; other words still go to the draft', async () => {
  const { askTypeFor } = await import('./requests-model.js')
  const state = withTypes([DINNER, ROOM])
  for (const said of ["what's for dinner", 'WHAT IS FOR DINNER?', "  What's for dinner!  "]) assert.equal(askTypeFor(said, state)?.id, 'dinner', said)
  assert.equal(askTypeFor('What is for dinner tomorrow and lunch?', state), null)
  assert.equal(askTypeFor('Room issue', state), null, 'only an ask is answered at once')
  assert.equal(askTypeFor('', state), null)
  const loaded = [], views = []
  const form = { }
  const store = { getState: () => ({ ...state, viewState: {} }), setViewState: (patch) => views.push(patch), loadDetail: (path) => { loaded.push(path); return { ok: true } } }
  const original = globalThis.FormData
  globalThis.FormData = class { constructor() {} get() { return "What's for dinner" } }
  try { await requestsBindings.submit['requests-draft'](store, form) } finally { globalThis.FormData = original }
  assert.deepEqual(loaded, ['/v1/platform/ask-answers/dinner'])
  assert.equal(views.at(-1).requestsUi.drafted, false, 'no draft is made for an ask')
})

test('the answer names its source and when it was read, in each language, and escapes what the source sent', () => {
  const ok = answerOf({ facts: [{ label: 'Main hall · dinner', text: 'Soup, <b>Rice</b>' }], notice: 'Labels are informational.' })
  assert.match(ok, /data-ask-answer="answered"/); assert.match(ok, /Answered at once/); assert.match(ok, /Main hall · dinner/)
  assert.match(ok, /Source: dining\.menu/); assert.match(ok, /Read /); assert.match(ok, /Nothing was requested or recorded about you\./)
  assert.doesNotMatch(ok, /<b>Rice/)
  const es = answerOf({ facts: [{ label: 'Comedor', text: 'Sopa' }] }, withTypes([DINNER], ES))
  assert.match(es, /Respuesta al instante/); assert.match(es, /Fuente: dining\.menu/); assert.match(es, /Leído /)
})

test('with no source connected, nothing found or a failed read, the answer says so, shows no facts and never claims it was read', () => {
  const notConnected = answerOf({ outcome: 'not-connected', readAt: null })
  assert.match(notConnected, /data-ask-answer="not-connected"/); assert.match(notConnected, /has not connected this yet/); assert.doesNotMatch(notConnected, /Read |<dl|Nothing was requested/)
  assert.match(answerOf({ outcome: 'not-connected', readAt: null }, withTypes([DINNER], ES)), /aún no ha conectado esto/)
  assert.match(answerOf({ outcome: 'nothing-found' }), /Nothing was made up/)
  assert.match(answerOf({ outcome: 'unavailable', readAt: null }), /Try again/)
  assert.match(answerOf({ outcome: 'surprise', facts: [{ label: 'x', text: 'y' }] }), /data-ask-answer="unavailable"/)
})
