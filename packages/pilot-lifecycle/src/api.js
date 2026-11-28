import { html, raw } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/pilot-kernel'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

const unit = (id) => {
  const found = GW_MCP_WORK_UNIT_REGISTRY.find(item => item.id === `highered.${id}`)
  if (!found) throw new Error(`Unknown lifecycle work unit: ${id}`)
  return found
}
const read = (id) => { const item = unit(id); return Object.freeze({ id, label: item.label, path: item.api.path }) }
export const lifecycleResources = Object.freeze(Object.fromEntries([
  'admissions.application-status', 'admissions.requirements', 'admissions.queue',
  'enrollment.offer', 'enrollment.matriculation', 'enrollment.yield-scenario',
  'student-aid.aid-summary', 'student-aid.disbursement', 'aid-eligibility.eligibility', 'registration.schedule',
].map(id => [id, read(id)])))

/** These are request controls, never local state transitions. */
export const LIFECYCLE_API_ACTIONS = Object.freeze({
  uploadItem: { unit: 'admissions.document-submission', resource: 'admissions.application-status', label: 'Request evidence review', fields: [{ name: 'evidenceRef', label: 'Existing evidence reference' }] },
  acceptOffer: { unit: 'enrollment.acceptance', resource: 'enrollment.offer', label: 'Request offer acceptance', fixed: { decision: 'accept' } },
  declineOffer: { unit: 'enrollment.acceptance', resource: 'enrollment.offer', label: 'Request offer decline', fixed: { decision: 'decline' } },
  respondLoan: { unit: 'student-aid.loan-decision', resource: 'student-aid.aid-summary', label: 'Request a loan decision', fields: [{ name: 'loanId', label: 'Loan reference' }, { name: 'decision', label: 'Decision', options: ['accept', 'reduce', 'decline'] }, { name: 'amount', label: 'Requested amount (if reducing)', optional: true }] },
  completeStep: { unit: 'enrollment.onboarding-task', resource: 'enrollment.matriculation', label: 'Request onboarding completion', fields: [{ name: 'taskId', label: 'Onboarding task reference' }, { name: 'evidenceRef', label: 'Completion evidence reference' }] },
  register: { unit: 'registration.registration-change', resource: 'registration.schedule', label: 'Request registration change', fields: [{ name: 'sectionId', label: 'Section reference' }, { name: 'operation', label: 'Change', options: ['add', 'drop', 'swap'] }] },
  decideApplication: { unit: 'admissions.decision', resource: 'admissions.queue', label: 'Recommend an admissions decision', fields: [{ name: 'applicationId', label: 'Application reference' }, { name: 'decision', label: 'Recommendation', options: ['admit', 'deny', 'waitlist', 'request-info'] }], subject: true },
})
export const LIFECYCLE_API_UNAVAILABLE = Object.freeze({
  submitApplication: 'Initial application submission has no connected operation yet.',
  releaseAid: 'Releasing or holding an entire aid package has no connected operation yet.',
  clearHold: 'Clearing a registration hold has no connected operation yet.',
  respondAid: 'Whole-package aid acceptance is unavailable. A loan response is a separate request.',
  markNoticesRead: 'The prototype notice list has no connected read-receipt operation.',
  setNoticePref: 'Use the platform notification preferences; prototype preferences are not copied to the server.',
})

/** Consumers opt into named operations; the server still authorizes every request. */
export const createLifecycleApi = ({ actions = [], unavailable = [] } = {}) => {
  for (const action of actions) if (!LIFECYCLE_API_ACTIONS[action]) throw new Error(`Unknown lifecycle action: ${action}`)
  for (const action of unavailable) if (!LIFECYCLE_API_UNAVAILABLE[action]) throw new Error(`Unknown lifecycle gap: ${action}`)
  const submissions = new WeakMap()
  const selected = actions.map(id => ({ id, ...LIFECYCLE_API_ACTIONS[id] }))
  const allows = (path, method) => method === 'POST' && selected.some(action => unit(action.unit).api.path === path)
  const submit = async (store, actionId, values) => {
    const action = selected.find(item => item.id === actionId)
    if (!action) return { ok: false, code: 'NOT_AVAILABLE' }
    const rationale = String(values.rationale || '').trim()
    if (rationale.length < 3) return { ok: false, code: 'RATIONALE_REQUIRED' }
    const payload = { ...action.fixed }
    for (const field of action.fields || []) {
      const value = String(values[field.name] || '').trim()
      if ((!value && !field.optional) || (field.options && !field.options.includes(value))) return { ok: false, code: 'INVALID_INPUT' }
      if (value) payload[field.name] = value
    }
    if (action.subject && (!values.subject || !values.accessReason)) return { ok: false, code: 'ACCESS_REASON_REQUIRED' }
    const body = { rationale, goal: action.label, payload, ...(action.subject ? { subject: values.subject, accessReason: values.accessReason } : {}) }
    const key = JSON.stringify([store.getState().actor?.id, actionId, body])
    let calls = submissions.get(store)
    if (!calls) { calls = new Map(); submissions.set(store, calls) }
    // Keep uncertain requests too: retrying blindly may create a second server proposal.
    if (calls.has(key)) return calls.get(key)
    const pending = Promise.resolve(store.change(unit(action.unit).api.path, body))
    calls.set(key, pending)
    return pending
  }
  return Object.freeze({
    allows, submit,
    render(id, data) {
      return html`${renderApiRecord(data.data ?? data)}
        ${selected.filter(action => action.resource === id).map(action => html`<form class="card" data-form="lifecycle-proposal" data-operation="${action.id}"><h3>${action.label}</h3><p>This submits a proposal. The owning service decides whether it can proceed; this form does not change the lifecycle record.</p>
          ${(action.fields || []).map(field => html`<label>${field.label}${field.options ? html`<select name="${field.name}">${field.options.map(value => html`<option value="${value}">${value}</option>`)}</select>` : html`<input name="${field.name}" maxlength="200" ${field.optional ? '' : raw('required')} />`}</label>`)}
          ${action.subject ? html`<label>Person record reference<input name="subject" required maxlength="100" /></label><label>Why you need this record<input name="accessReason" required minlength="3" maxlength="500" /></label>` : ''}
          <label for="lifecycle-reason-${action.id}">Reason</label><textarea id="lifecycle-reason-${action.id}" name="rationale" required minlength="3" maxlength="2000"></textarea><button class="btn">Submit request</button></form>`)}
        ${unavailable.map(action => html`<p role="status">${LIFECYCLE_API_UNAVAILABLE[action]}</p>`)}`
    },
    bindings: { submit: { 'lifecycle-proposal': (store, form) => submit(store, form.dataset.operation, Object.fromEntries([...form.elements].filter(el => el.name).map(el => [el.name, el.value]))) } },
  })
}
