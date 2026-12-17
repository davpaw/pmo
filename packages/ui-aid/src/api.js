import { createLifecycleApi } from '@highered/ui-lifecycle'
import { button, decisionCard, html, lookupInput } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { appealsMessage } from './appeals-copy.js'
import { queueMessage } from './aid-queue-copy.js'

const lifecycle = createLifecycleApi({ actions: ['releaseAid'] })
const AID_UNITS = new Set(['highered.student-aid.package-release', 'highered.student-aid.package-response', 'highered.student-aid.aid-appeal', 'highered.aid-eligibility.exception-review'])
const READS = Object.freeze({
  application: { label: 'Applicant status', path: '/v1/admissions/application-status' },
  award: { label: 'Aid award summary', path: '/v1/student-aid/aid-summary' },
  eligibility: { label: 'Continuing-student eligibility', path: '/v1/aid-eligibility/eligibility' },
})
const LOOKUP_SUBJECT_SUGGESTIONS = Object.freeze(['student-1', 'applicant-1', 'person-1'])
const ACCESS_REASON_SUGGESTIONS = Object.freeze(['Aid review', 'Eligibility check', 'Appeal review'])
export const aidResources = Object.freeze({
  inbox: { id: 'aid-inbox', label: 'Aid review inbox', path: '/v1/platform/inbox' },
  proposals: { id: 'aid-proposals', label: 'Visible aid requests', path: '/v1/platform/proposals' },
})

const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()
const relevant = proposal => (proposal.workUnitIds || proposal.steps?.map(step => step.workUnitId) || []).some(id => AID_UNITS.has(id))
const held = new WeakMap()
const selectedRead = new WeakMap()
const lastDecision = new WeakMap()
const once = (store, path, body) => {
  let calls = held.get(store)
  if (!calls) { calls = new Map(); held.set(store, calls) }
  const key = JSON.stringify([store.getState().actor?.id, path, body])
  if (!calls.has(key)) calls.set(key, Promise.resolve(store.change(path, body)).then(result => {
    if (result?.status >= 400 && result.status < 500) calls.delete(key)
    return result
  }))
  return calls.get(key)
}
const card = (proposal, canDecide) => decisionCard({
  id: proposal.id, title: proposal.intent?.goal || proposal.id, headingLevel: 3,
  body: html`<p>Server request ${proposal.id}: <strong>${proposal.status}</strong></p>
  ${renderApiRecord({ workUnitIds: proposal.workUnitIds || proposal.steps?.map(step => step.workUnitId), decision: proposal.decision, delivery: proposal.delivery })}`,
  withForm: Boolean(canDecide && proposal.status === 'awaiting_approval' && proposal.revision),
  form: { kind: 'aid-review', data: { id: proposal.id, revision: proposal.revision }, minlength: 3, maxlength: 2000 },
  reasonId: `aid-reason-${proposal.id}`, reasonName: 'rationale', reasonLabel: 'Reason for decision',
  actions: [{ id: 'approve', label: 'Approve request', kind: 'approve' }, { id: 'reject', label: 'Reject request', kind: 'decline' }],
})

export const aidApi = Object.freeze({
  viewState: true,
  allows(path, method) {
    if (lifecycle.allows(path, method)) return true
    if (method === 'GET') return /^\/v1\/(admissions\/application-status|student-aid\/aid-summary|aid-eligibility\/eligibility)\?subject=[^&#]+&accessReason=[^&#]+$/.test(path)
    if (method !== 'POST') return false
    return path === '/v1/aid-eligibility/rule-simulation' || /^\/v1\/platform\/proposals\/[a-zA-Z0-9_-]+\/(approve|reject)$/.test(path)
  },
  render(id, body, state) {
    const actor = state.actor
    if (id === 'detail') {
      const kind = actor && selectedRead.get(actor)
      return html`<h3>${READS[kind]?.label || 'Authorized record'}</h3>${kind === 'award' ? lifecycle.render('student-aid.aid-summary', body, state) : renderApiRecord(body.data ?? body)}<p>Applicant status, aid awards and continuing-student eligibility are separate server records.</p>`
    }
    if (id === 'aid-inbox') {
      const waiting = (body.queue || []).filter(relevant)
      const recent = (body.recent || []).filter(relevant)
      const decision = actor && lastDecision.get(actor)
      return html`${state.route === 'aid' ? html`<p>${queueMessage(state, 'queue.needMeaning')}</p><p>Review a person’s applicant status and aid award separately. The server requires a record reference and an access reason.</p>
        <form data-form="aid-lookup"><label>Record type<select name="kind"><option value="application">Applicant status</option><option value="award">Aid award summary</option><option value="eligibility">Continuing-student eligibility</option></select></label><label>Person record reference${lookupInput({ id: 'aid-subject', name: 'subject', required: true, maxlength: 100, options: LOOKUP_SUBJECT_SUGGESTIONS, aiPrompt: 'Suggest a valid person record reference for this aid lookup.' })}</label><label>Reason for access${lookupInput({ id: 'aid-access-reason', name: 'accessReason', required: true, minlength: 3, maxlength: 500, options: ACCESS_REASON_SUGGESTIONS, aiPrompt: 'Suggest an appropriate access reason for this aid lookup.' })}</label>${button({ label: 'Read authorized record', type: 'submit' })}</form>
        <p role="status">Package release and hold require the current authorized award record, independent approval and server execution.</p>
        ${actor?.roles?.includes('financial_aid_reviewer') ? html`<form data-form="aid-rule-simulation"><h3>Propose an eligibility rule simulation</h3><label>Review goal<textarea name="summary" required minlength="3" maxlength="500"></textarea></label>${button({ label: 'Submit proposal', type: 'submit' })}</form>` : ''}` : ''}
        <h3>${state.route === 'aid-appeals' ? appealsMessage(state, 'appeals.title') : queueMessage(state, 'queue.connectedTitle')}</h3>
        ${waiting.length ? waiting.map(item => card(item, true)) : html`<p>No aid decisions are waiting in your server inbox.</p>`}
        ${recent.length ? html`<h3>Recent aid decisions</h3>${recent.map(item => card(item, false))}` : ''}
        ${decision ? html`<p role="status">Server request ${decision.id} is ${decision.status}. Approval and execution are separate server states.</p>` : ''}`
    }
    if (id === 'aid-proposals') {
      const proposals = (body.proposals || []).filter(relevant)
      return proposals.length ? html`${proposals.map(item => card(item, false))}` : html`<p>${appealsMessage(state, 'appeals.connectedNone')}</p>`
    }
    return undefined
  },
  bindings: {
    click: lifecycle.bindings.click,
    submit: {
      ...lifecycle.bindings.submit,
      'aid-lookup': (store, form) => {
        const actor = store.getState().actor
        if (!actor) return { ok: false, code: 'ROLE_REQUIRED' }
        const kind = field(form, 'kind')
        if (!READS[kind]) return { ok: false, code: 'UNKNOWN_RECORD' }
        const subject = field(form, 'subject'), accessReason = field(form, 'accessReason')
        if (!subject || accessReason.length < 3) return { ok: false, code: 'ACCESS_REASON_REQUIRED' }
        selectedRead.set(actor, kind)
        return lifecycle.loadRecord(store, READS[kind].path, subject, accessReason)
      },
      'aid-rule-simulation': async (store, form) => {
        const actor = store.getState().actor
        if (!actor?.roles?.includes('financial_aid_reviewer')) return { ok: false, code: 'ROLE_REQUIRED' }
        const summary = field(form, 'summary')
        if (summary.length < 3) return { ok: false, code: 'INVALID_INPUT' }
        const response = await once(store, '/v1/aid-eligibility/rule-simulation', { summary })
        if (response?.status >= 200 && response.status < 300 && response.body?.proposal && store.getState().actor === actor) {
          lastDecision.set(actor, response.body.proposal)
          await store.load()
        }
        return response
      },
      'aid-review': async (store, form, event) => {
        const actor = store.getState().actor
        const action = event.submitter?.value
        if (!['approve', 'reject'].includes(action)) return { ok: false, code: 'INVALID_ACTION' }
        const item = store.getState().resources['aid-inbox']?.data?.queue?.find(proposal => proposal.id === form.dataset.id && relevant(proposal))
        if (!item || item.revision !== form.dataset.revision) return { ok: false, code: 'PROPOSAL_CHANGED' }
        const rationale = field(form, 'rationale')
        if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
        const response = await once(store, `/v1/platform/proposals/${encodeURIComponent(item.id)}/${action}`, { rationale, baseRevision: item.revision })
        if (response?.status >= 200 && response.status < 300 && response.body?.proposal && store.getState().actor === actor) {
          lastDecision.set(actor, response.body.proposal)
          await store.load()
        }
        return response
      },
    },
  },
})
