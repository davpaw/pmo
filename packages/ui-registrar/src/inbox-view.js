import { html, statusPill } from '@highered/shared-ui'
import { renderDecisionInbox, statusChip } from '@highered/ui-requests'
import { sayCenter } from './command-center-copy.js'

/**
 * The registrar's decision list on the command center (step 8.2.43). With nothing selected it is a short queue (what the list is for is
 * returned by About this page); once a request is selected the shared decision screen draws it, with its reasons, policy trace and the
 * same Approve and Decline form, so no decision path changes (G-037).
 */
export const renderRegistrarQueue = (state, meta) => {
  if ((state.proposals ?? []).some((item) => item.id === state.selectedProposalId && item.approverRole === state.role)) return renderDecisionInbox(state, meta)
  const say = sayCenter(state), mine = (state.proposals ?? []).filter((item) => item.approverRole === state.role)
  const pending = mine.filter((item) => item.status === 'pending'), decided = mine.filter((item) => item.status !== 'pending')
  const row = (proposal) => html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${proposal.id}">
    <span><strong>${proposal.title}</strong><small>${proposal.subjectName}</small></span>${proposal.status === 'pending' ? statusPill({ label: say('inbox.due', { due: proposal.due }), tone: 'warn' }) : statusChip(proposal)}
  </button></li>`
  return html`<div class="stack" data-decisions-screen><section class="queue" aria-labelledby="queue-title">
    <h1 id="queue-title">${say('inbox.waiting')} <span class="count">${pending.length}</span></h1>
    ${pending.length ? html`<ul class="plain">${pending.map(row)}</ul>` : html`<p class="muted">${say('inbox.empty')}</p>`}
    ${decided.length ? html`<h2 class="small">${say('inbox.decided')}</h2><ul class="plain">${decided.map(row)}</ul>` : ''}
  </section></div>`
}
