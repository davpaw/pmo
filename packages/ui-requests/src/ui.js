import { button, decisionCard, html, raw, statusPill } from '@highered/shared-ui'
import { BASE_ERRORS, OUTCOME, chip, personOf, renderTimeline, roleLabel, when } from '@highered/ui-kernel'
import { renderRouted } from './decisions-view.js'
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
const statusOf = (proposal) => {
  const [label, tone] = proposal.status === 'pending' ? [`With ${roleLabel(proposal.approverRole).toLowerCase()}`, 'warn'] : STATUS[proposal.status] || [proposal.status, 'neutral']
  return { label, tone }
}
export const statusChip = (proposal) => statusPill(statusOf(proposal))

const IMPACT_LABELS = Object.freeze({ graduation: 'Graduation', aid: 'Aid', tuition: 'Tuition', seats: 'Seats' })
const labelOf = (key) => IMPACT_LABELS[key] || `${key.charAt(0).toUpperCase()}${key.slice(1)}`

/** The effect of a proposal as labelled figures. Any keys work; the four student ones keep their labels. */
export const renderImpact = (impact) => html`<dl class="impact">
  ${Object.entries(impact).map(([key, value]) => html`<div><dt>${labelOf(key)}</dt><dd>${value}</dd></div>`)}
</dl>`

export const fieldChips = (fields, tone) => fields.length ? fields.map((field) => statusPill({ label: field, tone })) : html`<span class="muted">none</span>`

export const consentChip = (scopes = []) => button({
  label: `◐ ${scopes.length ? `Used: ${scopes.map(scopeLabel).join(', ')}` : 'No personal data used'}`,
  data: { action: 'navigate', route: 'trust' },
})

const renderDetail = (state, p) => {
  if (state.access?.proposalId === p.id && state.access.outcome === 'denied') {
    const error = ERRORS[state.access.code]
    return html`<div class="card answer--blocked" role="alert"><h2>${error.title}</h2>
      <p>${state.access.code === 'CONSENT_REQUIRED' ? `${p.subjectName} has not allowed staff to open their academic plan.` : error.message}</p>
      <p class="muted">${state.access.code === 'CONSENT_REQUIRED' ? 'The attempt was logged and the student can see it.' : error.action}</p></div>`
  }
  const pending = p.status === 'pending'
  return decisionCard({
    id: 'detail', title: p.title, headingLevel: 2, status: statusOf(p),
    summary: html`${p.subjectName} · requested ${when(p.requestedAt)}`, open: true, detailsLabel: 'Plan, reasons, policy and impact',
    body: html`${p.closedReason && html`<p class="notice notice--warn">${ERRORS[p.closedReason].message}</p>`}${!pending && html`<div class="notice">${p.decision ? html`<strong>${p.decision.by} ${p.decision.decision === 'approve' ? 'approved' : 'declined'}:</strong> ${p.decision.reason}` : statusLine(p)}</div>`}`,
    sections: [
      { title: 'Plan', items: p.plan, ordered: false },
      { title: 'Why', items: p.rationale },
      { title: 'If you approve', body: renderImpact(p.impact) },
      { title: 'Policy', body: html`<ul class="plain">${p.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}</li>`)}</ul>`, text: `Sources: ${p.citations.join(' · ')}` },
      { title: 'History', body: renderTimeline(p.timeline) },
    ],
    withForm: pending, form: { kind: 'decide', data: { id: p.id }, maxlength: 500 }, reasonId: 'reason', reasonLabel: 'Reason (the requester can see it)',
    actions: [
      { id: 'approve', label: 'Approve', kind: 'approve' }, { id: 'reject', label: 'Decline', kind: 'decline' },
      { id: 'trace', label: 'Full policy trace', data: { action: 'open-drawer', topic: 'proposal', ref: p.id } },
    ],
  })
}

/** The decision queue every approving role uses: what is waiting, and the detail with a reason form. */
export const renderDecisionInbox = (state) => {
  const mine = state.proposals.filter((p) => p.approverRole === state.role)
  const pending = mine.filter((p) => p.status === 'pending')
  const decided = mine.filter((p) => p.status !== 'pending')
  const selected = mine.find((p) => p.id === state.selectedProposalId)
  const queueItem = (p) => html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${p.id}" ${p.id === state.selectedProposalId ? raw('aria-current="true"') : ''}>
    <span><strong>${p.title}</strong><small>${p.subjectName}</small></span>${p.status === 'pending' ? statusPill({ label: `Due ${p.due}`, tone: 'warn' }) : statusChip(p)}
  </button></li>`
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">Needs your decision <span class="count">${pending.length}</span></h1>
      ${pending.length ? html`<ul class="plain">${pending.map(queueItem)}</ul>` : html`<p class="muted">Nothing is waiting. New requests appear here by due time.</p>${renderRouted(state)}`}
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
