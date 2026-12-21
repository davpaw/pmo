import { CONSENT_SCOPES } from './data.js'
import { button, decisionCard, html, raw } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { renderProposalReasoning } from './proposal-reasoning.js'
import { decisionTitle, renderDecisionHeader } from './decision-header.js'
import { renderWorkflowReview, workflowReviewAllows, workflowReviewBindings } from './workflow-review.js'
import { debugOn, renderAskAnswer, renderRequestsScreen, studentRequestCard } from './requests-view.js'
import { requestsBindings } from './requests-actions.js'
import { ticketBindings } from './tickets-actions.js'
import { renderTicketDetail, renderTicketQueue } from './tickets-view.js'
import { requestsMessage as m, requestsText as text } from './requests-copy.js'
import { renderSupportQueue, supportQueueBindings } from './support-queue.js'
import { decisionFacts, draftReasonBar, renderInboxScreen } from './decisions-view.js'
import { decideAccessReport, renderAccessReportQueue } from './access-reports-view.js'

export const requestResources = Object.freeze({
  proposals: { id: 'proposals', label: 'Your requests', path: '/v1/platform/proposals' },
  inbox: { id: 'inbox', label: 'Decision inbox', path: '/v1/platform/inbox' },
  requestTypes: { id: 'request-types', label: 'Request types', path: '/v1/platform/request-types' },
  consent: { id: 'consent', label: 'Your permissions', path: '/v1/platform/consent' },
  access: { id: 'access', label: 'Who accessed your record', path: '/v1/platform/access-log' },
})
const proposalCard = (proposal, state) => {
  const decidable = Boolean(proposal.revision && proposal.intent)
  const waiting = proposal.status === 'awaiting_approval'
  const actions = waiting
    ? [{ id: 'approve', label: text(state, 'card.approve'), kind: 'approve' }, { id: 'reject', label: text(state, 'card.decline'), kind: 'decline' }]
    : proposal.status === 'approved' ? [{ id: 'execute', label: text(state, 'card.executeAction'), kind: 'primary' }] : []
  return decisionCard({
    id: proposal.id, title: decisionTitle(proposal), headingLevel: 3,
    body: html`${renderDecisionHeader(proposal, state)}
      ${decisionFacts(proposal, state)}
      ${button({ label: text(state, 'card.details'), data: { action: 'api-detail', id: proposal.id } })}
      ${proposal.intent && debugOn(state) ? html`<details><summary>${m(state, 'card.recordDetails')}</summary>${renderApiRecord(proposal, 0, state?.preferences)}</details>` : ''}
      ${decidable ? renderProposalReasoning(proposal, state) : ''}`,
    withForm: decidable, form: { kind: 'api-decision', data: { id: proposal.id, revision: proposal.revision }, maxlength: 2000 },
    reasonId: `reason-${proposal.id}`, reasonName: 'rationale', reasonLabel: text(state, 'card.reasonLabel'), actions,
    note: html`${waiting ? draftReasonBar(proposal, state) : ''}${proposal.status === 'approved' ? html`<p>${m(state, 'card.executeNote')}</p>` : ''}`,
  })
}

export const apiRequests = Object.freeze({
  // The decision inbox keeps a small view state (which support request needs a confirmation or a reason); it holds no record data.
  viewState: true,
  allows: (path, method) => workflowReviewAllows(path, method) || (path === '/v1/platform/consent' && method === 'PUT') || (/^\/v1\/platform\/proposals\/[^/?#]+\/(approve|reject|execute)$/.test(path) && method === 'POST') || (/^\/v1\/platform\/access-reports\/[^/?#]+\/decide$/.test(path) && method === 'POST') || (/^\/v1\/platform\/proposals\/[^/?#]+$/.test(path) && method === 'GET') || (/^\/v1\/platform\/service-tickets$/.test(path) && method === 'POST') || (/^\/v1\/platform\/service-tickets\/[^/?#]+$/.test(path) && method === 'GET') || (/^\/v1\/platform\/service-tickets\/[^/?#]+\/(note|close)$/.test(path) && method === 'POST') || (/^\/v1\/platform\/ask-answers\/[a-z][a-z0-9-]{1,39}$/.test(path) && method === 'GET') || (/^\/v1\/platform\/support-appointments\/[^/?#]+\/decide$/.test(path) && method === 'POST'),
  render(id, data, state) {
    if (id === 'detail' && data.ticket) return renderTicketDetail(data.ticket, state)
    if (id === 'detail' && data.answer) return renderAskAnswer(data.answer, state)
    if (id === 'detail') return data.review ? renderWorkflowReview(data.review, { detail: true, actorId: state.actor?.id }) : state.role === 'student' ? studentRequestCard(data.proposal, state) : proposalCard(data.proposal, state)
    if (id === 'proposals') return renderRequestsScreen(data, state)
    if (id === 'inbox') return html`${renderInboxScreen(data, state, proposalCard)}${renderAccessReportQueue(data, state)}${renderSupportQueue(data, state)}${renderTicketQueue(data, state)}${data.workflowQueue?.length || data.workflowRecent?.length ? html`<section aria-label="Workflow configuration reviews">${(data.workflowQueue || []).map(review => renderWorkflowReview(review))}${(data.workflowRecent || []).map(review => renderWorkflowReview(review))}</section>` : ''}`
    if (id === 'consent') {
      const held = new Set(data.scopes || [])
      const choices = [...CONSENT_SCOPES, ...[...held].filter(scope => !CONSENT_SCOPES.some(item => item.id === scope)).map(scope => ({ id: scope, label: scope, releases: 'Permission previously granted on your account.' }))]
      return html`<form data-form="api-consent"><fieldset><legend>What you allow</legend>${choices.map(scope => html`<label><input type="checkbox" name="scope" value="${scope.id}" ${held.has(scope.id) ? raw('checked') : ''} />${scope.label}<p>${scope.releases}</p></label>`)}</fieldset><p>Removing a permission revokes it on the server.</p><button class="btn">Save permissions</button></form>`
    }
    return undefined
  },
  bindings: {
    click: { ...workflowReviewBindings.click, ...requestsBindings.click, ...ticketBindings.click, 'api-detail': (store, el) => store.loadDetail(`/v1/platform/proposals/${encodeURIComponent(el.dataset.id)}`) },
    submit: {
      ...workflowReviewBindings.submit,
      ...requestsBindings.submit,
      ...ticketBindings.submit,
      'api-access-report': decideAccessReport,
      ...supportQueueBindings.submit,
      'api-consent': (store, form) => store.change('/v1/platform/consent', { scopes: [...form.querySelectorAll('input[name=scope]:checked')].map(input => input.value) }, 'PUT'),
      'api-decision': (store, form, event) => {
        const action = event.submitter?.value
        if (!['approve', 'reject', 'execute'].includes(action)) return
        return store.change(`/v1/platform/proposals/${encodeURIComponent(form.dataset.id)}/${action}`, { rationale: form.elements.rationale.value, baseRevision: form.dataset.revision })
      },
    },
  },
})
