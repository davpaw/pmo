import { decisionCard, html, statusPill } from '@highered/shared-ui'
import { renderDecisionInbox } from '@highered/ui-requests'
import { decisionRecord, schedulingKind } from './decision-record.js'
import { numberText, sayFor } from './copy.js'

/** The existing inbox and shared decision controls, with scheduling-specific context. */
export const renderSchedulerInbox = state => {
 const say = sayFor(state), selected = state.proposals.find(item => item.id === state.selectedProposalId && item.approverRole === state.role)
 // Non-scheduling requests keep their own consent and detail presentation.
 if (selected && (selected.subjectIsYou || schedulingKind(selected) === 'other')) return renderDecisionInbox(state)
 const mine = state.proposals.filter(item => item.approverRole === state.role || state.role === 'scheduler' && item.kind === 'schedule-scenario' && item.status === 'rejected' && state.scenarios.some(s => s.proposalId === item.id))
 const pending = mine.filter(item => item.status === 'pending')
 const status = item => ({ label: say(`decisions.status.${['pending', 'approved', 'rejected'].includes(item.status) ? item.status : 'other'}`), tone: item.status === 'rejected' ? 'warn' : 'neutral' })
 const record = item => {
  if (item.subjectIsYou) return ''
  const scenario = state.scenarios.find(s => s.proposalId === item.id || state.handoffs.some(h => h.proposalId === item.id && h.scenarioId === s.id))
  return decisionRecord(state, { item, reference: scenario?.id, reason: item.rationale?.join(' '), comment: item.approverRole === 'registrar' ? item.decision?.reason : null, evidence: scenario?.checked, draft: state.role === 'scheduler' && item.kind === 'schedule-scenario' && item.status === 'rejected' && !!scenario })
 }
 const detail = selected ? state.access?.proposalId !== selected.id || state.access.outcome !== 'allowed' ? html`<p role="alert">${say('decisions.denied')}</p>` : decisionCard({
  id: 'detail', title: say(`decisions.kind.${schedulingKind(selected)}`), headingLevel: 2, status: status(selected), open: true, detailsLabel: say('decisions.detail'), body: record(selected),
  sections: [{ title: say('decisions.plan'), items: selected.plan }, { title: say('decisions.policy'), items: selected.trace.map(item => item.rule) }, { title: say('decisions.history'), items: selected.timeline.map(item => item.label) }],
  withForm: selected.status === 'pending', form: { kind: 'decide', data: { id: selected.id }, maxlength: 500 }, reasonId: 'reason', reasonLabel: say('decisions.decisionReason'),
  actions: [{ id: 'approve', label: say('decisions.approve'), kind: 'approve' }, { id: 'reject', label: say('decisions.decline'), kind: 'decline' }, { id: 'trace', label: say('decisions.trace'), data: { action: 'open-drawer', topic: 'proposal', ref: selected.id } }],
 }) : ''
 return html`<div class="stack" data-decisions-screen><section class="queue" aria-labelledby="queue-title">
  <h1 id="queue-title">${say('decisions.title')} <span class="count">${numberText(state, pending.length)}</span></h1>
  ${!pending.length ? html`<p class="muted">${say('decisions.empty')}</p>` : ''}
  <ul class="plain stack">${mine.map(item => html`<li class="card">${statusPill(status(item))}${item.approverRole === state.role ? html`<button type="button" class="queue-item" data-action="select-proposal" data-id="${item.id}">${say(`decisions.kind.${schedulingKind(item)}`)} · ${item.subjectName}</button>` : ''}${record(item)}</li>`)}</ul>
 </section>${detail}<footer class="muted">${say('decisions.privacy')}</footer></div>`
}
