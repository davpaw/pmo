import { html, raw } from '@highered/shared-ui'
import { BASE_ERRORS, OUTCOME, chip, personOf, renderTimeline, roleLabel, when } from '@highered/pilot-kernel'
import { ALWAYS_WITHHELD, CONSENT_SCOPES, REQUEST_ERRORS, SCOPE_FIELDS } from './data.js'

const ERRORS = { ...BASE_ERRORS, ...REQUEST_ERRORS }

const STATUS = Object.freeze({
  approved: ['Approved', 'ok'],
  rejected: ['Declined', 'danger'],
  withdrawn: ['Withdrawn', 'neutral'],
  closed: ['Closed', 'neutral'],
})

export const scopeLabel = (id) => CONSENT_SCOPES.find((scope) => scope.id === id)?.label || id

/** Fields sent to and withheld from the assistant for a set of scopes. */
export const minimizationFor = (scopes) => ({
  sent: [...new Set(scopes.flatMap((scope) => SCOPE_FIELDS[scope]?.sent || []))],
  withheld: [...new Set([...ALWAYS_WITHHELD, ...scopes.flatMap((scope) => SCOPE_FIELDS[scope]?.withheld || [])])],
})

export const statusLine = (proposal) => {
  const approver = personOf(proposal.approverRole)
  switch (proposal.status) {
    case 'pending': return `With ${approver}. A decision is due within ${proposal.due}.`
    case 'approved': return `Approved by ${proposal.decision?.by || approver}.`
    case 'rejected': return `Declined by ${proposal.decision?.by || approver}: ${proposal.decision?.reason || 'no reason recorded'}`
    case 'withdrawn': return 'You withdrew this request.'
    case 'closed': return 'Closed because staff record access was turned off.'
    default: return proposal.status
  }
}

/** A proposal's status. A pending one names who must decide it. */
export const statusChip = (proposal) => (proposal.status === 'pending'
  ? chip(`With ${roleLabel(proposal.approverRole).toLowerCase()}`, 'warn')
  : chip(...(STATUS[proposal.status] || [proposal.status, 'neutral'])))

const IMPACT_LABELS = Object.freeze({ graduation: 'Graduation', aid: 'Aid', tuition: 'Tuition', seats: 'Seats' })
const labelOf = (key) => IMPACT_LABELS[key] || `${key.charAt(0).toUpperCase()}${key.slice(1)}`

/** The effect of a proposal as labelled figures. Any keys work; the four student ones keep their labels. */
export const renderImpact = (impact) => html`<dl class="impact">
  ${Object.entries(impact).map(([key, value]) => html`<div><dt>${labelOf(key)}</dt><dd>${value}</dd></div>`)}
</dl>`

export const fieldChips = (fields, tone) => fields.length ? fields.map((field) => chip(field, tone)) : html`<span class="muted">none</span>`

export const consentChip = (scopes = []) => html`<button type="button" class="chip chip--consent" data-action="navigate" data-route="trust">
  <span aria-hidden="true">◐</span>
  ${scopes.length ? `Used: ${scopes.map(scopeLabel).join(', ')}` : 'No personal data used'}
</button>`

const renderDetail = (state, p) => {
  if (state.access?.proposalId === p.id && state.access.outcome === 'denied') {
    const error = ERRORS[state.access.code]
    return html`<div class="card answer--blocked" role="alert"><h2>${error.title}</h2>
      <p>${state.access.code === 'CONSENT_REQUIRED' ? `${p.subjectName} has not allowed staff to open their academic plan.` : error.message}</p>
      <p class="muted">${state.access.code === 'CONSENT_REQUIRED' ? 'The attempt was logged and the student can see it.' : error.action}</p></div>`
  }
  return html`<article class="card" aria-labelledby="detail-title">
    <div class="row row--between"><h2 id="detail-title">${p.title}</h2>${statusChip(p)}</div>
    <p class="muted">${p.subjectName} · requested ${when(p.requestedAt)}</p>
    ${p.closedReason && html`<p class="notice notice--warn">${ERRORS[p.closedReason].message}</p>`}
    <h3>Plan</h3><ul>${p.plan.map((step) => html`<li>${step}</li>`)}</ul>
    <h3>Why</h3><ul>${p.rationale.map((line) => html`<li>${line}</li>`)}</ul>
    <h3>If you approve</h3>${renderImpact(p.impact)}
    <h3>Policy</h3>
    <ul class="plain">${p.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}</li>`)}</ul>
    <p class="muted">Sources: ${p.citations.join(' · ')}</p>
    ${p.status === 'pending' ? html`<form data-form="decide" data-id="${p.id}" class="decide">
      <label for="reason">Reason (the requester can see it)</label>
      <textarea id="reason" name="reason" rows="3" maxlength="500" required></textarea>
      <div class="row">
        <button type="submit" class="btn btn--primary" name="decision" value="approve">Approve</button>
        <button type="submit" class="btn" name="decision" value="reject">Decline</button>
        <button type="button" class="btn btn--quiet" data-action="open-drawer" data-topic="proposal" data-ref="${p.id}">Full policy trace</button>
      </div>
    </form>` : html`<div class="notice">${p.decision ? html`<strong>${p.decision.by} ${p.decision.decision === 'approve' ? 'approved' : 'declined'}:</strong> ${p.decision.reason}` : statusLine(p)}</div>`}
    ${renderTimeline(p.timeline)}
  </article>`
}

/** The decision queue every approving role uses: what is waiting, and the detail with a reason form. */
export const renderDecisionInbox = (state) => {
  const mine = state.proposals.filter((p) => p.approverRole === state.role)
  const pending = mine.filter((p) => p.status === 'pending')
  const decided = mine.filter((p) => p.status !== 'pending')
  const selected = mine.find((p) => p.id === state.selectedProposalId)
  const queueItem = (p) => html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${p.id}" ${p.id === state.selectedProposalId ? raw('aria-current="true"') : ''}>
    <span><strong>${p.title}</strong><small>${p.subjectName}</small></span>${p.status === 'pending' ? chip(`Due ${p.due}`, 'warn') : statusChip(p)}
  </button></li>`
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">Needs your decision <span class="count">${pending.length}</span></h1>
      ${pending.length ? html`<ul class="plain">${pending.map(queueItem)}</ul>` : html`<p class="muted">Nothing is waiting. New requests appear here by due time.</p>`}
      ${decided.length > 0 && html`<h2 class="small">Decided</h2><ul class="plain">${decided.map(queueItem)}</ul>`}
    </section>
    <section class="detail" aria-label="Request detail">${selected ? renderDetail(state, selected) : html`<div class="card"><p class="muted">Select a request to review it. Opening a student’s plan is logged and the student can see it.</p></div>`}</section>
  </div>`
}

export const proposalDrawer = (state, drawer) => {
  const p = state.proposals.find((item) => item.id === drawer.ref)
  return {
    title: 'Policy trace',
    body: p ? html`<ul class="plain">${p.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}</li>`)}</ul>
      ${p.scopes.length > 0 && html`<h3>Consent</h3><p>Staff record access: ${state.consent['records-release'] ? 'on' : 'off'}</p>`}
      <h3>Sources</h3><ul>${p.citations.map((c) => html`<li>${c}</li>`)}</ul>
      <h3>History</h3>${renderTimeline(p.timeline)}` : html`<p>Not found.</p>`,
  }
}
