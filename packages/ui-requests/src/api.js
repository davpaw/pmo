import { CONSENT_SCOPES } from './data.js'
import { button, decisionCard, html, raw } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { renderProposalReasoning } from './proposal-reasoning.js'
import { decisionTitle, renderDecisionHeader } from './decision-header.js'
import { renderWorkflowReview, workflowReviewAllows, workflowReviewBindings } from './workflow-review.js'
import { renderRequestsScreen, studentRequestCard } from './requests-view.js'
import { requestsBindings } from './requests-actions.js'

export const requestResources = Object.freeze({
  proposals: { id: 'proposals', label: 'Your requests', path: '/v1/platform/proposals' },
  inbox: { id: 'inbox', label: 'Decision inbox', path: '/v1/platform/inbox' },
  consent: { id: 'consent', label: 'Your permissions', path: '/v1/platform/consent' },
  access: { id: 'access', label: 'Who accessed your record', path: '/v1/platform/access-log' },
})
const proposalCard = (proposal, state) => {
  const decidable = Boolean(proposal.revision && proposal.intent)
  const actions = proposal.status === 'awaiting_approval'
    ? [{ id: 'approve', label: 'Approve', kind: 'approve' }, { id: 'reject', label: 'Decline or withdraw', kind: 'decline' }]
    : proposal.status === 'approved' ? [{ id: 'execute', label: 'Execute approved request', kind: 'primary' }] : []
  return decisionCard({
    id: proposal.id, title: decisionTitle(proposal), headingLevel: 3,
    body: html`${renderDecisionHeader(proposal, state)}
      ${button({ label: 'Review current details', data: { action: 'api-detail', id: proposal.id } })}
      ${proposal.intent ? html`<details><summary>Request, policy and audit details</summary>${renderApiRecord(proposal)}</details>` : ''}
      ${decidable ? renderProposalReasoning(proposal, state) : ''}`,
    withForm: decidable, form: { kind: 'api-decision', data: { id: proposal.id, revision: proposal.revision }, maxlength: 2000 },
    reasonId: `reason-${proposal.id}`, reasonName: 'rationale', reasonLabel: 'Reason', actions,
    note: proposal.status === 'approved' ? html`<p>Approval is recorded. Execution requires a recent verified second factor and an approving role.</p>` : '',
  })
}

export const apiRequests = Object.freeze({
  allows: (path, method) => workflowReviewAllows(path, method) || (path === '/v1/platform/consent' && method === 'PUT') || (/^\/v1\/platform\/proposals\/[^/?#]+\/(approve|reject|execute)$/.test(path) && method === 'POST') || (/^\/v1\/platform\/proposals\/[^/?#]+$/.test(path) && method === 'GET'),
  render(id, data, state) {
    if (id === 'detail') return data.review ? renderWorkflowReview(data.review, { detail: true, actorId: state.actor?.id }) : state.role === 'student' ? studentRequestCard(data.proposal, state) : proposalCard(data.proposal, state)
    if (id === 'proposals') return renderRequestsScreen(data, state)
    if (id === 'inbox') return html`<h3>Waiting for a decision</h3>${data.queue?.length ? data.queue.map((item) => proposalCard(item, state)) : html`<p>No decisions are waiting.</p>`}<h3>Recent decisions</h3>${(data.recent || []).map((item) => proposalCard(item, state))}${data.workflowQueue?.length || data.workflowRecent?.length ? html`<section aria-label="Workflow configuration reviews">${(data.workflowQueue || []).map(review => renderWorkflowReview(review))}${(data.workflowRecent || []).map(review => renderWorkflowReview(review))}</section>` : ''}`
    if (id === 'consent') {
      const held = new Set(data.scopes || [])
      const choices = [...CONSENT_SCOPES, ...[...held].filter(scope => !CONSENT_SCOPES.some(item => item.id === scope)).map(scope => ({ id: scope, label: scope, releases: 'Permission previously granted on your account.' }))]
      return html`<form data-form="api-consent"><fieldset><legend>What you allow</legend>${choices.map(scope => html`<label><input type="checkbox" name="scope" value="${scope.id}" ${held.has(scope.id) ? raw('checked') : ''} />${scope.label}<p>${scope.releases}</p></label>`)}</fieldset><p>Removing a permission revokes it on the server.</p><button class="btn">Save permissions</button></form>`
    }
    return undefined
  },
  bindings: {
    click: { ...workflowReviewBindings.click, ...requestsBindings.click, 'api-detail': (store, el) => store.loadDetail(`/v1/platform/proposals/${encodeURIComponent(el.dataset.id)}`) },
    submit: {
      ...workflowReviewBindings.submit,
      ...requestsBindings.submit,
      'api-consent': (store, form) => store.change('/v1/platform/consent', { scopes: [...form.querySelectorAll('input[name=scope]:checked')].map(input => input.value) }, 'PUT'),
      'api-decision': (store, form, event) => {
        const action = event.submitter?.value
        if (!['approve', 'reject', 'execute'].includes(action)) return
        return store.change(`/v1/platform/proposals/${encodeURIComponent(form.dataset.id)}/${action}`, { rationale: form.elements.rationale.value, baseRevision: form.dataset.revision })
      },
    },
  },
})
