import { button, html } from '@highered/shared-ui'
import { decisionTitle } from './decision-header.js'
import { requestsMessage as m, requestsText as text } from './requests-copy.js'
import { ROUTED_UNITS, WITHOUT_STUDENT_PLANS } from './decisions-copy.js'
import { approversOf, decidersOf, effectsOf } from './requests-model.js'
import { dateOf, listOf, reasonBlock } from './requests-view.js'

/**
 * The Decisions screen for an approving office, drawn from the inbox the platform returns: what was read and when, the kinds
 * of request routed to this office, and for each request who it is for, the effect the server states, when a decision is due
 * and who decides. A drafted reason only fills the reason box; the decision, with whatever the person leaves in the box, is
 * recorded only by the existing Approve or Decline form (G-037). Only the server's fields are used (G-036 for the words).
 */
export const routedKinds = (state) => (ROUTED_UNITS[state?.role] ?? []).map(([module, key]) => ({ unit: `highered.${module}.${key}`, key }))

export const renderRouted = (state) => {
  const kinds = routedKinds(state)
  return html`<section class="stack" aria-labelledby="decisions-routed-title" data-decisions-routed>
    <h4 id="decisions-routed-title">${m(state, 'decisions.routed')}</h4>
    ${kinds.length ? html`<ul>${kinds.map((kind) => html`<li data-routed-unit="${kind.unit}">${m(state, `unit.${kind.key}`)}</li>`)}</ul>` : html`<p>${m(state, 'decisions.routedNone')}</p>`}
    ${WITHOUT_STUDENT_PLANS.includes(state?.role) ? '' : html`<p class="muted">${m(state, 'decisions.opening')}</p>`}</section>`
}

/** Who the request is for, what approving does, when it is due and who decides, from the server's fields; else "not stated". */
export const decisionFacts = (proposal, state) => {
  const asked = proposal.subjectId ?? proposal.intent?.subject?.id
  const notices = effectsOf(proposal)
  const waiting = proposal.status === 'awaiting_approval'
  const due = waiting ? dateOf(state, proposal.expiresAt) : ''
  const deciders = waiting ? decidersOf(proposal) : (approversOf(proposal).length ? approversOf(proposal) : decidersOf(proposal))
  const unstated = m(state, 'facts.unstated')
  return html`<section aria-label="${text(state, 'facts.title')}" data-decision-facts><dl class="api-facts">
    <div><dt>${m(state, 'facts.asked')}</dt><dd data-fact="asked">${asked ?? unstated}</dd></div>
    <div><dt>${m(state, 'facts.effect')}</dt><dd data-fact="effect">${notices.length ? html`<ul>${notices.map((notice) => html`<li>${notice}</li>`)}</ul>` : unstated}</dd></div>
    ${waiting ? html`<div><dt>${m(state, 'facts.due')}</dt><dd data-fact="due">${due || unstated}</dd></div>` : ''}
    <div><dt>${m(state, 'facts.decides')}</dt><dd data-fact="decides">${deciders.length ? listOf(state, deciders) : unstated}</dd></div>
  </dl>${waiting ? '' : reasonBlock(proposal, state)}</section>`
}

/** Buttons that put a drafted reason in the form's reason box. They send nothing. */
export const draftReasonBar = (proposal, state) => {
  const goal = decisionTitle(proposal)
  return html`<p class="muted">${m(state, 'draft.reasonNote')}</p>
    <div class="row" data-reason-drafts>
      ${button({ label: text(state, 'draft.reasonApprove'), data: { action: 'requests-draft-reason', text: text(state, 'draft.textApprove', { goal }) } })}
      ${button({ label: text(state, 'draft.reasonDecline'), data: { action: 'requests-draft-reason', text: text(state, 'draft.textDecline', { goal }) } })}
    </div>`
}

/** The whole inbox: what was read, the waiting requests (or why none, and what is routed here), then recent decisions. */
export const renderInboxScreen = (data, state, card) => {
  const queue = data?.queue ?? [], recent = data?.recent ?? []
  const when = dateOf(state, state?.connection?.lastCheckedAt)
  return html`<p data-inbox-read>${when ? m(state, 'decisions.read', { when }) : m(state, 'decisions.readNoTime')} ${m(state, 'decisions.countWaiting', { count: queue.length })} ${m(state, 'decisions.countRecent', { count: recent.length })}</p>
    <h3>${m(state, 'decisions.waiting')}</h3>
    ${queue.length ? queue.map((item) => card(item, state)) : html`<p data-inbox-empty>${m(state, 'decisions.emptyWaiting')}</p>${renderRouted(state)}`}
    <h3>${m(state, 'decisions.recent')}</h3>
    ${recent.length ? recent.map((item) => card(item, state)) : html`<p>${m(state, 'decisions.recentNone')}</p>`}`
}
