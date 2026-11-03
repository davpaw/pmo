/**
 * HTML for the intent bar and the inbox. Pure strings in, strings out, with
 * every dynamic value escaped; `bindInbox` and `bindIntentBar` are the only
 * functions that touch the DOM and they use event delegation so a re-render
 * never loses a handler.
 */
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))

const STATUS_TEXT = Object.freeze({
  awaiting_approval: 'Needs decision', approved: 'Approved', executed: 'Done', observed: 'Done and checked', rejected: 'Declined', expired: 'Expired', rolled_back: 'Undone',
  drafted: 'Drafted', policy_checked: 'Checked', simulated: 'Simulated',
})

const list = (items, render) => (items.length ? `<ul>${items.map((item) => `<li>${render(item)}</li>`).join('')}</ul>` : '')

export const renderIntentBar = ({ value = '', result = null, suggestions = [], placeholder = 'Say what you want done, e.g. "Switch me to computer science and graduate by May 2029"', channel = 'web' } = {}) => `
  <section class="ix-bar" aria-label="Ask or request" data-channel="${escapeHtml(channel)}">
    <form class="ix-bar-form" data-ix-form="intent">
      <label class="ix-bar-label" for="ix-intent-input">What would you like to do?</label>
      <div class="ix-bar-row">
        <input id="ix-intent-input" type="text" name="utterance" autocomplete="off" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" />
        <button type="submit">Go</button>
      </div>
    </form>
    ${suggestions.length ? `<div class="ix-bar-suggestions">${suggestions.map((item) => `<button type="button" data-ix-suggest="${escapeHtml(item)}">${escapeHtml(item)}</button>`).join('')}</div>` : ''}
    ${result ? `<p class="ix-bar-result" role="status" data-kind="${escapeHtml(result.kind)}">${escapeHtml(result.message)}</p>` : ''}
  </section>`

export const renderProposalCard = (card, { open = false, rationale = '', busy = false } = {}) => {
  const attention = card.urgency.violations || card.urgency.overdue || card.urgency.escalated
  const { controls } = card
  const disabled = (name) => (controls[name].enabled && !busy ? '' : ` disabled title="${escapeHtml(controls[name].reason)}"`)
  return `
    <article class="ix-card${attention ? ' ix-card--attention' : ''}" data-proposal-id="${escapeHtml(card.id)}" data-status="${escapeHtml(card.status)}">
      <header class="ix-card-head">
        <h4>${escapeHtml(card.title)}</h4>
        <span class="ix-ref">${escapeHtml(card.ref)}</span>
        <span class="ix-status ix-status--${escapeHtml(card.status)}">${escapeHtml(STATUS_TEXT[card.status] || card.status)}</span>
        ${card.urgency.overdue ? '<span class="ix-flag">Overdue</span>' : ''}
        ${card.urgency.escalated ? '<span class="ix-flag">Escalated</span>' : ''}
      </header>
      <p class="ix-summary">${escapeHtml(card.summary)}${card.subjectId ? ` <span class="ix-subject">For ${escapeHtml(card.subjectId)}</span>` : ''}</p>
      <details${open || attention ? ' open' : ''}>
        <summary>Plan, reasons, policy, and simulated impact</summary>
        <section class="ix-section" aria-label="Plan">
          <h5>Plan</h5>
          <ol>${card.plan.map((step) => `
            <li>
              <strong>${escapeHtml(step.label)}</strong>${step.summary ? ` &mdash; ${escapeHtml(step.summary)}` : ''}
              ${step.adjustable.map((field) => `
                <label class="ix-adjust">${escapeHtml(field.label)}
                  <input type="number" inputmode="numeric" min="${field.min}" max="${field.max}" value="${escapeHtml(field.value)}" data-ix-adjust${controls.modify.enabled && !busy ? '' : ' disabled'} data-step-index="${step.index}" data-field="${escapeHtml(field.field)}" />
                </label>`).join('')}
            </li>`).join('')}
          </ol>
        </section>
        <section class="ix-section" aria-label="Why">
          <h5>Why</h5>
          <p>${escapeHtml(card.rationale)}</p>
          ${list(card.citations, (citation) => `${escapeHtml(citation.label || citation.ref)} <span class="ix-kind">${escapeHtml(citation.kind)}</span>`)}
        </section>
        <section class="ix-section" aria-label="Policy">
          <h5>Policy</h5>
          ${list(card.policyTrace.lines, escapeHtml)}
          ${list(card.policyTrace.tasks, (task) => `${escapeHtml(task.role || 'Any approver')}: ${escapeHtml(task.status)}${task.satisfiedBy ? ` by ${escapeHtml(task.satisfiedBy)}` : ''}${task.escalatedTo ? ` (escalated to ${escapeHtml(task.escalatedTo)})` : ''}`)}
        </section>
        <section class="ix-section" aria-label="Simulated impact">
          <h5>Simulated impact</h5>
          ${card.impact.simulated ? list(card.impact.highlights, escapeHtml) : '<p>Not simulated.</p>'}
          ${list(card.impact.violations, (violation) => `<span class="ix-violation ix-violation--${escapeHtml(violation.severity)}">${escapeHtml(violation.severity)}</span> ${escapeHtml(violation.message)}`)}
        </section>
      </details>
      <footer class="ix-actions">
        <label class="ix-reason">Reason
          <input type="text" data-ix-rationale value="${escapeHtml(rationale)}" placeholder="Required to approve, decline, or adjust" />
        </label>
        <button type="button" class="ix-approve" data-ix-action="approve"${disabled('approve')}>Approve</button>
        <button type="button" data-ix-action="modify"${disabled('modify')}>Adjust</button>
        <button type="button" class="ix-reject" data-ix-action="reject"${disabled('reject')}>Decline</button>
        <button type="button" data-ix-action="run"${disabled('run')}>Carry out</button>
      </footer>
    </article>`
}

const METRIC_BASIS_NOTE = Object.freeze({
  recorded: 'Baselines come from recorded module visits.',
  mixed: 'Baselines are recorded where module visits exist and estimated for the rest.',
  estimated: 'Baselines are estimates, not telemetry.',
})

export const renderMetricsStrip = (summary) => `
  <section class="ix-metrics" aria-label="Screens avoided">
    <strong>${summary.screensAvoided}</strong> screens avoided across ${summary.tasks} task${summary.tasks === 1 ? '' : 's'}
    (${Math.round(summary.avoidedShare * 100)}% of the module-screen baseline; ${Math.round(summary.intentShare * 100)}% of tasks done from the intent bar or inbox).
    <span class="ix-note">${METRIC_BASIS_NOTE[summary.basis] || METRIC_BASIS_NOTE.estimated}</span>
  </section>`

export const renderInbox = ({ inbox, approvers = [], activeApproverId = '', metricsSummary = null, flash = null, loading = false, drafts = {}, busy = false } = {}) => {
  if (loading || !inbox) return '<section class="ix-inbox" aria-busy="true"><p>Loading your inbox&hellip;</p></section>'
  return `
    <section class="ix-inbox" aria-label="Approver inbox">
      <header class="ix-inbox-head">
        <div>
          <h2>Needs your decision</h2>
          <p>${inbox.counts.needsDecision} waiting, ${inbox.counts.exceptions} flagged as exceptions.</p>
        </div>
        ${approvers.length ? `<label class="ix-approver">Acting as
          <select data-ix-approver>${approvers.map((approver) => `<option value="${escapeHtml(approver.id)}"${approver.id === activeApproverId ? ' selected' : ''}>${escapeHtml(approver.name)}</option>`).join('')}</select>
        </label>` : ''}
      </header>
      ${flash ? `<p class="ix-flash ix-flash--${flash.ok ? 'ok' : 'error'}" role="status">${escapeHtml(flash.message)}</p>` : ''}
      ${inbox.exceptions.length ? `<h3>Exceptions</h3>${inbox.exceptions.map((card) => renderProposalCard(card, { open: true, rationale: drafts[card.id], busy })).join('')}` : ''}
      ${inbox.items.filter((card) => !inbox.exceptions.includes(card)).length ? `<h3>Decisions</h3>${inbox.items.filter((card) => !inbox.exceptions.some((item) => item.id === card.id)).map((card) => renderProposalCard(card, { rationale: drafts[card.id], busy })).join('')}` : ''}
      ${inbox.empty ? '<p class="ix-empty">Nothing needs your decision right now.</p>' : ''}
      ${inbox.recent.length ? `<h3>Recently decided</h3>${list(inbox.recent, (card) => `${escapeHtml(card.ref)} ${escapeHtml(card.title)} &mdash; ${escapeHtml(STATUS_TEXT[card.status] || card.status)}`)}` : ''}
      ${metricsSummary ? renderMetricsStrip(metricsSummary) : ''}
    </section>`
}

/**
 * Delegated handlers. `onDecide({ action, proposalId, rationale, changes })` is
 * called for approve, decline, adjust, and carry out; `onApprover(id)` for the
 * persona switch. Returns a function that removes the handlers.
 */
export const bindInbox = (root, { onDecide, onApprover, onDraft } = {}) => {
  const click = (event) => {
    const button = event.target.closest?.('[data-ix-action]')
    if (!button || button.disabled) return
    const card = button.closest('[data-proposal-id]')
    const changes = [...card.querySelectorAll('[data-ix-adjust]')].map((input) => ({ stepIndex: Number(input.dataset.stepIndex), field: input.dataset.field, value: input.value }))
    onDecide?.({ action: button.dataset.ixAction, proposalId: card.dataset.proposalId, rationale: card.querySelector('[data-ix-rationale]')?.value || '', changes })
  }
  const change = (event) => {
    if (event.target.matches?.('[data-ix-approver]')) onApprover?.(event.target.value)
  }
  const input = (event) => {
    if (event.target.matches?.('[data-ix-rationale]')) onDraft?.(event.target.closest('[data-proposal-id]').dataset.proposalId, event.target.value)
  }
  root.addEventListener('input', input)
  root.addEventListener('click', click)
  root.addEventListener('change', change)
  return () => { root.removeEventListener('input', input); root.removeEventListener('click', click); root.removeEventListener('change', change) }
}

/** `onSubmit(utterance)` for the form and for suggestion buttons. */
export const bindIntentBar = (root, { onSubmit } = {}) => {
  const submit = (event) => {
    const form = event.target.closest?.('[data-ix-form="intent"]')
    if (!form) return
    event.preventDefault()
    onSubmit?.(String(new FormData(form).get('utterance') || '').trim())
  }
  const click = (event) => {
    const button = event.target.closest?.('[data-ix-suggest]')
    if (button) onSubmit?.(button.dataset.ixSuggest)
  }
  root.addEventListener('submit', submit)
  root.addEventListener('click', click)
  return () => { root.removeEventListener('submit', submit); root.removeEventListener('click', click) }
}
