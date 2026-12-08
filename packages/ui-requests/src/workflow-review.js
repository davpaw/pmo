import { button, decisionCard, html } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { WORKFLOW_CONTRACT_VERSION, WORKFLOW_DICTIONARY } from '../../../src/contracts/workflow.js'

/** Whole-message catalog; the shared inbox does not import a role package. */
export const WORKFLOW_REVIEW_MESSAGES = Object.freeze({
  title: 'Workflow configuration review', open: 'Review the current workflow version', version: 'Content version', structure: 'Proposed workflow structure',
  changes: 'Changes from the active version', simulation: 'Simulation evidence', approve: 'Approve this version', reject: 'Decline this version',
  reason: WORKFLOW_DICTIONARY.fields.rationale, self: 'Someone else must review your version.',
  effect: 'Approval records a decision about this exact definition. It does not activate the definition or execute its steps.',
  unavailable: 'This workflow review uses an unsupported contract. Refresh before deciding.',
})
const date = value => {
  try { return new Intl.DateTimeFormat(globalThis.document?.documentElement?.lang || 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) } catch { return '' }
}
export const workflowReviewAllows = (path, method) => (/^\/v1\/platform\/workflows\/reviews\/[A-Za-z0-9_.-]{1,120}$/.test(path) && method === 'GET') || (/^\/v1\/platform\/workflows\/reviews\/[A-Za-z0-9_.-]{1,120}\/(approve|reject)$/.test(path) && method === 'POST')
export const renderWorkflowReview = (review, { detail = false, actorId } = {}) => {
  const t = WORKFLOW_REVIEW_MESSAGES
  if (!review || review.contractVersion !== WORKFLOW_CONTRACT_VERSION) return html`<p role="status">${t.unavailable}</p>`
  const deciding = detail && actorId !== review.authorId && review.status === 'in_review'
  const body = !detail ? button({ label: t.open, data: { action: 'api-workflow-detail', id: review.id } }) : html`
      <p>${t.effect}</p><details><summary>${t.version}</summary><p>${review.digest}</p></details>
      <section aria-labelledby="workflow-structure-${review.id}"><h4 id="workflow-structure-${review.id}">${t.structure}</h4>${renderApiRecord(review.workspace)}</section>
      <section aria-labelledby="workflow-diff-${review.id}"><h4 id="workflow-diff-${review.id}">${t.changes}</h4><ul>${(review.changes || []).map(change => html`<li>${renderApiRecord(change)}</li>`)}</ul></section>
      <section aria-labelledby="workflow-simulation-${review.id}"><h4 id="workflow-simulation-${review.id}">${t.simulation}</h4>${renderApiRecord(review.simulation)}</section>
      ${actorId === review.authorId ? html`<p role="status">${t.self}</p>` : review.status !== 'in_review' && review.decision ? html`<p>${review.decision.rationale}</p>` : ''}`
  return decisionCard({
    id: `workflow-review-${review.id}`, title: `${t.title}: ${review.title}`, headingLevel: 3, summary: `${review.status} · ${date(review.submittedAt)}`, body,
    withForm: deciding, form: { kind: 'api-workflow-decision', data: { id: review.id, revision: review.revision, digest: review.digest }, maxlength: 500 },
    reasonId: `workflow-reason-${review.id}`, reasonName: 'rationale', reasonLabel: t.reason,
    actions: [{ id: 'approve', label: t.approve, kind: 'approve' }, { id: 'reject', label: t.reject, kind: 'decline' }],
  })
}
export const workflowReviewBindings = {
  click: { 'api-workflow-detail': (store, element) => store.loadDetail(`/v1/platform/workflows/reviews/${encodeURIComponent(element.dataset.id)}`) },
  submit: { 'api-workflow-decision': (store, form, event) => {
    const decision = event.submitter?.value
    if (!['approve', 'reject'].includes(decision)) return
    return store.change(`/v1/platform/workflows/reviews/${encodeURIComponent(form.dataset.id)}/${decision}`, { baseRevision: Number(form.dataset.revision), digest: form.dataset.digest, rationale: form.elements.rationale.value })
  } },
}
