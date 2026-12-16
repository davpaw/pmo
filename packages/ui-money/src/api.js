import { button, decisionCard, html, lookupInput } from '@highered/shared-ui'
import { SMALL_COUNT, ELIGIBILITY_RULE_LIMITS, validateEligibilityRule } from '@highered/aid-eligibility'
import { renderApiRecord } from '@highered/ui-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { renderServerDecisions } from './server-decisions.js'
import { renderServerExceptions } from './server-exceptions.js'

// Inventory: existing authorized reads cover individual eligibility, renewal,
// disbursement, multi-year aid and account/plan checks; reconciliation is an
// aggregate. Rules are proposals, decisions/execution stay on the server.
// Editing impact gates, renewal counters and payment-plan terms is unavailable.
const unit = id => GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === `highered.${id}`)
const inbox = { id: 'money-inbox', label: 'Money decisions', path: '/v1/platform/inbox' }
const proposals = { id: 'money-proposals', label: 'Money requests', path: '/v1/platform/proposals' }
const lookup = { id: 'money-lookup', label: 'Authorized record lookup', path: '/v1/platform/inbox' }
const reconciliation = { id: 'money-reconciliation', label: unit('finances.reconciliation').label, path: unit('finances.reconciliation').api.path }
export const moneyResources = Object.freeze({ inbox, proposals, lookup, reconciliation })
const unitsByRole = {
 'aid-reviewer': ['student-aid.aid-appeal', 'aid-eligibility.exception-review'],
 'aid-director': ['aid-eligibility.rule-simulation'],
 'student-accounts': ['finances.payment-plan'],
}
const authority = { 'aid-reviewer': 'financial_aid_reviewer', 'aid-director': 'aid-director', 'student-accounts': 'student-accounts' }
const LOOKUP_SUBJECT_SUGGESTIONS = Object.freeze(['person-1', 'student-1', 'applicant-1'])
const ACCESS_REASON_SUGGESTIONS = Object.freeze(['Aid review', 'Account reconciliation review', 'Disbursement check'])
const words = {
 en: { subject: 'Person record reference', access: 'Reason for access', kind: 'Record type', read: 'Read authorized record', installments: 'Requested installments (optional)', reason: 'Reason', gpa: 'Minimum GPA', pace: 'Minimum completion percent', simulate: 'Request rule simulation', approve: 'Approve', reject: 'Decline', execute: 'Execute approved request', execution: 'Approval and execution are separate. Execution needs the server’s verified second factor and current authorization; refreshed records establish the result.', gaps: 'Impact-gate editing, renewal-counter editing and payment-plan term editing have no connected operation here. No local rule or account is changed.', amounts: 'Amounts without a declared currency retain their source denomination in cents.', preview: 'The server evaluates the proposed rule and records a governed request. This does not apply a new threshold locally.', empty: 'No relevant money requests are available.', result: 'Server response', small: 'fewer than {count}', accounts: 'These are the platform’s aggregate figures and name no account. Age of balances and change against last term appear only when the platform supplies them. An individual account opens with a stated reason.', accountsOpen: 'Open the account lookup (a reason is required)', limit: 'At risk means a student whose current GPA or completion pace is below the thresholds; newly at risk means a student who meets them now and would fall below them under a proposal. The server evaluates a proposal and records the result, but it does not send this screen the aid director’s limit or the preview numbers, so they are not shown here, and a note to the director cannot be sent from here. The limit is unchanged by anything on this screen.' },
 es: { subject: 'Referencia del registro de la persona', access: 'Motivo del acceso', kind: 'Tipo de registro', read: 'Consultar registro autorizado', installments: 'Cuotas solicitadas (opcional)', reason: 'Motivo', gpa: 'Promedio mínimo', pace: 'Porcentaje mínimo de finalización', simulate: 'Solicitar simulación de regla', approve: 'Aprobar', reject: 'Rechazar', execute: 'Ejecutar solicitud aprobada', execution: 'La aprobación y la ejecución son pasos separados. La ejecución requiere un segundo factor verificado y autorización vigente del servidor; los registros actualizados establecen el resultado.', gaps: 'La edición de límites de impacto, contadores de renovación y condiciones de cuotas no tiene una operación conectada aquí. No se modifica ninguna regla ni cuenta local.', amounts: 'Los importes sin moneda declarada conservan su denominación original en centavos.', preview: 'El servidor evalúa la regla propuesta y registra una solicitud sujeta a aprobación. Esto no aplica un umbral nuevo localmente.', empty: 'No hay solicitudes financieras pertinentes disponibles.', result: 'Respuesta del servidor', small: 'menos de {count}', accounts: 'Son las cifras agregadas de la plataforma y no nombran ninguna cuenta. La antigüedad de los saldos y el cambio frente al período anterior aparecen solo cuando la plataforma los envía. Una cuenta individual se abre con un motivo indicado.', accountsOpen: 'Abrir la consulta de cuentas (se requiere un motivo)', limit: 'En riesgo es un estudiante cuyo promedio o ritmo de finalización actual está por debajo de los umbrales; recién en riesgo es quien los cumple ahora y quedaría por debajo con una propuesta. El servidor evalúa una propuesta y registra el resultado, pero no envía a esta pantalla el límite del director de ayuda financiera ni las cifras de la vista previa, así que no se muestran aquí, y desde aquí no se puede enviar una nota al director. Nada de esta pantalla cambia el límite.' },
}
const copy = state => words[state.preferences?.language?.split('-')[0]] || words.en
const hasAuthority = state => state.actor?.roles?.includes(authority[state.role])
const bodyOf = read => read?.data?.data ?? read?.data
const ready = (state, id) => {
 const data = bodyOf(state.resources[id])
 const shape = id === proposals.id ? Array.isArray(data?.proposals) : [inbox.id, lookup.id].includes(id) ? Array.isArray(data?.queue) : data?.found === true
 return shape && data?.loaded !== false && !data?.notLoaded && hasAuthority(state) && state.identity.status === 'loaded' && state.resources[id]?.status === 'loaded' && !state.resources[id].stale && state.connection.online && !state.connection.needsRefresh && !state.connection.uncertain
}
const owned = (item, state, id) => (item.workUnitIds || item.steps?.map(step => step.workUnitId) || []).some(id => [...(unitsByRole[state.role] || []), ...(id === proposals.id && state.role === 'aid-reviewer' ? ['aid-eligibility.rule-simulation'] : [])].some(key => id === unit(key).id))
const rows = (state, id) => { const data = bodyOf(state.resources[id]); return [...(Array.isArray(data?.queue) ? data.queue : []), ...(Array.isArray(data?.recent) ? data.recent : []), ...(Array.isArray(data?.proposals) ? data.proposals : [])].filter(item => owned(item, state, id)) }
const field = (form, name) => String(form.elements.namedItem(name)?.value || '').trim()
const lookupKinds = state => {
 if (state.role === 'student-accounts' && state.route === 'plan-check') return ['finances.plan-request-check', 'finances.account-balance']
 if (state.role !== 'aid-reviewer') return []
 return ({ eligibility: ['aid-eligibility.eligibility'], 'aid-disbursement': ['student-aid.disbursement-dates', 'student-aid.disbursement'], 'aid-multi-year': ['student-aid.multi-year-plan'], 'aid-terms': ['aid-eligibility.renewal'] })[state.route] || []
}
const display = (value, state, key = '', currency, aggregate = false, depth = 0) => {
 if (depth > 6) return value
 if (typeof value === 'number' && Number.isFinite(value)) {
  if (aggregate && /accounts|awardsChecked|count/i.test(key) && value > 0 && value < SMALL_COUNT) return copy(state).small.replace('{count}', new Intl.NumberFormat(state.preferences.locale).format(SMALL_COUNT))
  return new Intl.NumberFormat(state.preferences.locale, /Cents$/.test(key) && currency ? { style: 'currency', currency } : {}).format(/Cents$/.test(key) && currency ? value / 100 : value)
 }
 if (typeof value === 'string' && /At$|On$|By$|asOf|date$/i.test(key) && /^\d{4}-\d\d-\d\d(?:T|$)/.test(value) && Number.isFinite(Date.parse(value))) return new Intl.DateTimeFormat(state.preferences.locale, { dateStyle: 'medium', timeZone: value.includes('T') ? state.preferences.timeZone || 'UTC' : 'UTC' }).format(new Date(value))
 if (Array.isArray(value)) return value.map(item => display(item, state, key, currency, aggregate, depth + 1))
 if (value && typeof value === 'object') {
  const declared = value.currency || value.currencyCode, denomination = typeof declared === 'string' && /^[A-Z]{3}$/.test(declared) ? declared : currency
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, display(item, state, name, denomination, aggregate, depth + 1)]))
 }
 return value
}
const held = new WeakMap(), outcomes = new WeakMap()
const once = (store, path, body) => {
 const actor = store.getState().actor, key = JSON.stringify([actor.id, store.getState().role, path, body])
 let calls = held.get(store)
 if (!calls) { calls = new Map(); held.set(store, calls) }
 if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(async response => {
  if (store.getState().actor === actor) { outcomes.set(actor, response); await store.load() }
  if (response?.status >= 400 && response.status < 500) calls.delete(key)
  return response
 }))
 return calls.get(key)
}
const outcome = state => { const response = outcomes.get(state.actor); return response ? html`<section role="status"><h3>${copy(state).result}</h3>${renderApiRecord(response.body?.proposal ? { id: response.body.proposal.id, status: response.body.proposal.status } : { code: response.body?.error?.code || response.code || 'NOT_CONFIRMED' }, 0, state.preferences)}</section>` : '' }
const card = (item, state, decisions) => {
 const t = copy(state)
 const open = decisions && item.revision && ['awaiting_approval', 'approved'].includes(item.status)
 return decisionCard({
  id: item.id, title: item.id, headingLevel: 3,
  body: renderApiRecord(display({ status: item.status, decision: item.decision }, state), 0, state.preferences),
  withForm: Boolean(open), form: { kind: 'money-decision', data: { id: item.id, revision: item.revision }, minlength: 3, maxlength: 2000 },
  reasonId: `money-reason-${item.id}`, reasonName: 'rationale', reasonLabel: t.reason,
  note: item.status === 'approved' ? html`<p>${t.execution}</p>` : '',
  actions: item.status === 'awaiting_approval'
   ? [{ id: 'approve', label: t.approve, kind: 'approve' }, { id: 'reject', label: t.reject, kind: 'decline' }]
   : [{ id: 'execute', label: t.execute, kind: 'primary' }],
 })
}
export const moneyApi = Object.freeze({
 allows(path, method) {
  if (method === 'GET') return /^\/v1\/(aid-eligibility\/(eligibility|renewal)|student-aid\/(disbursement-dates|disbursement|multi-year-plan)|finances\/(account-balance|plan-request-check))\?subject=[^&#]+&accessReason=[^&#]+(?:&installments=\d{1,2})?$/.test(path)
  return method === 'POST' && (path === unit('aid-eligibility.rule-simulation').api.path || /^\/v1\/platform\/proposals\/[^/?#]+\/(approve|reject|execute)$/.test(path))
 },
 render(id, body, state) {
  const t = copy(state), data = body.data ?? body
  if (id === 'detail') return html`${renderApiRecord(display(data, state), 0, state.preferences)}<p>${t.amounts}</p>`
  if (id === reconciliation.id) {
   const aggregate = Object.fromEntries(Object.entries(data).filter(([key]) => ['found', 'asOf', 'accounts', 'accountsWithExceptions', 'awardsChecked', 'ledger', 'byKind', 'ageing', 'trend', 'currency', 'currencyCode'].includes(key)))
   if (data.ledger) aggregate.ledger = Object.fromEntries(Object.entries(data.ledger).filter(([key]) => ['chargesCents', 'aidCents', 'paymentsCents', 'otherCreditsCents', 'balanceCents', 'currency', 'currencyCode'].includes(key)))
   if (data.byKind) aggregate.byKind = Object.fromEntries(Object.entries(data.byKind).map(([kind, item]) => [kind, { accounts: item.accounts, differenceCents: item.differenceCents }]))
   return html`${renderApiRecord(display(aggregate, state, '', undefined, true), 0, state.preferences)}<p>${t.amounts}</p>${state.route === 'accounts' && html`<p data-accounts-scope>${t.accounts}</p><button type="button" class="btn" data-action="navigate" data-route="plan-check" data-count-link="lookup">${t.accountsOpen}</button>`}`
  }
  if (id === lookup.id) return html`<p>${t.gaps}</p>${ready(state, id) && lookupKinds(state).length ? html`<form data-form="money-lookup"><label>${t.kind}<select name="kind">${lookupKinds(state).map(key => html`<option value="${key}">${unit(key).label}</option>`)}</select></label><label>${t.subject}${lookupInput({ id: 'money-subject', name: 'subject', required: true, maxlength: 100, options: LOOKUP_SUBJECT_SUGGESTIONS, aiPrompt: 'Suggest a valid person record reference for this money lookup.' })}</label><label>${t.access}${lookupInput({ id: 'money-access-reason', name: 'accessReason', required: true, minlength: 3, maxlength: 500, options: ACCESS_REASON_SUGGESTIONS, aiPrompt: 'Suggest an appropriate access reason for this money lookup.' })}</label>${state.role === 'student-accounts' ? html`<label>${t.installments}<input name="installments" type="number" min="2" max="24" step="1" /></label>` : ''}${button({ label: t.read, type: 'submit' })}</form>` : ''}`
  if ([inbox.id, proposals.id].includes(id)) {
   const items = rows(state, id)
   if (id === inbox.id && state.route === 'aid-exceptions') return html`${outcome(state)}<p>${t.gaps}</p><p>${t.execution}</p>${renderServerExceptions(state, { items, card: item => card(item, state, ready(state, id)) })}`
   if (id === inbox.id && state.route === 'inbox') return html`${outcome(state)}<p>${t.gaps}</p><p>${t.execution}</p>${renderServerDecisions(state, bodyOf(state.resources[id]), { items, card: item => card(item, state, ready(state, id)), unit })}`
   return html`${outcome(state)}${state.route === 'impact-gate' && html`<p data-limit-scope>${t.limit}</p>`}<p>${t.gaps}</p><p>${t.execution}</p>${items.length ? items.map(item => card(item, state, id === inbox.id && ready(state, id))) : html`<p>${t.empty}</p>`}
    ${id === proposals.id && state.role === 'aid-reviewer' && state.route === 'eligibility' && ready(state, id) && Array.isArray(data.proposals) ? html`<form data-form="money-rule"><p>${t.preview}</p><label>${t.gpa}<input name="minGpa" type="number" min="${ELIGIBILITY_RULE_LIMITS.minGpa.min}" max="${ELIGIBILITY_RULE_LIMITS.minGpa.max}" step="0.01" required /></label><label>${t.pace}<input name="minPace" type="number" min="${ELIGIBILITY_RULE_LIMITS.minPace.min}" max="${ELIGIBILITY_RULE_LIMITS.minPace.max}" step="0.1" required /></label><label>${t.reason}<textarea name="rationale" required minlength="3" maxlength="2000"></textarea></label>${button({ label: t.simulate, type: 'submit' })}</form>` : ''}`
  }
 },
 bindings: { submit: {
  'money-lookup': (store, form) => {
   const state = store.getState(), kind = field(form, 'kind'), subject = field(form, 'subject'), accessReason = field(form, 'accessReason'), installments = field(form, 'installments')
   if (!ready(state, lookup.id)) return { ok: false, code: 'NOT_READY' }
   if (!lookupKinds(state).includes(kind) || !subject || subject.length > 100 || accessReason.length < 3 || accessReason.length > 500 || (installments && (!/^\d{1,2}$/.test(installments) || Number(installments) < 2 || Number(installments) > 24))) return { ok: false, code: 'INVALID_INPUT' }
   return store.loadDetail(`${unit(kind).api.path}?${new URLSearchParams({ subject, accessReason, ...(kind === 'finances.plan-request-check' && installments ? { installments } : {}) })}`)
  },
  'money-rule': (store, form) => {
   const state = store.getState(), minGpa = Number(field(form, 'minGpa')), minPace = Number(field(form, 'minPace')), rationale = field(form, 'rationale')
   if (state.role !== 'aid-reviewer' || !ready(state, proposals.id)) return { ok: false, code: 'NOT_READY' }
   if (!field(form, 'minGpa') || !field(form, 'minPace') || validateEligibilityRule({ minGpa, minPace }).length > 0 || rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'INVALID_RULE' }
   return once(store, unit('aid-eligibility.rule-simulation').api.path, { rationale, payload: { rule: { minGpa, minPace } } })
  },
  'money-decision': (store, form, event) => {
   const state = store.getState(), action = event.submitter?.value, rationale = field(form, 'rationale')
   if (!ready(state, inbox.id)) return { ok: false, code: 'NOT_READY' }
   const item = rows(state, inbox.id).find(item => item.id === form.dataset.id && item.revision === form.dataset.revision)
   if (!item || !((item.status === 'awaiting_approval' && ['approve', 'reject'].includes(action)) || (item.status === 'approved' && action === 'execute'))) return { ok: false, code: 'PROPOSAL_CHANGED' }
   if (rationale.length < 3 || rationale.length > 2000) return { ok: false, code: 'RATIONALE_REQUIRED' }
   return once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/${action}`, { rationale, baseRevision: item.revision })
  },
 } },
})
export const moneyPlatform = role => Object.freeze({ roles: [authority[role]], domain: moneyApi, routes: role === 'student-accounts' ? { accounts: [reconciliation, inbox], reconciliation: [reconciliation], 'plan-check': [lookup], 'plan-terms': [inbox] } : role === 'aid-reviewer' ? { eligibility: [lookup, proposals], 'aid-exceptions': [inbox], 'aid-disbursement': [lookup], 'aid-multi-year': [lookup], 'aid-terms': [lookup], 'impact-gate': [inbox] } : { inbox: [inbox], 'impact-gate': [inbox], eligibility: [proposals], 'aid-terms': [proposals] } })
