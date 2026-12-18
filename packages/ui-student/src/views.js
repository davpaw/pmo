import { button, html } from '@highered/shared-ui'
import { renderTimeline } from '@highered/ui-kernel'
import {
  REQUEST_ERRORS, consentChip, renderImpact, statusChip, statusLine,
} from '@highered/ui-requests'
import { scheduleMessage } from './schedule-copy.js'
import { nextMoveFor } from './logic.js'
import { renderRegistrationConnected } from './registration-server-view.js'
import { renderPrivacy } from './privacy-view.js'
import { renderPrivacyConnected } from './privacy-server-view.js'
import { renderRegistration, renderSchedule, renderTodayCard } from './schedule-screen.js'
import { renderAcceptance } from './acceptance-view.js'
import { renderDueBanner, noticesFor } from './due-view.js'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'

export { renderSchedule }
/** The registration route: the whole Registration and important events widget. */
/** The privacy route: connected, the screen is drawn from the platform's consent, access log and access reports (8.27.33). */
export const renderPrivacyRoute = (state) => (state.resources ? renderPrivacyConnected(state) : renderPrivacy(state))
/**
 * Registration and events. In the demonstration it also holds the offer and its task checklist above the dates (8.27.28): below
 * 768px Home is the mobile shell, which holds no records, so the Your offer card opens the offer here. Same component as Home.
 */
export const renderRegistrationRoute = (state) => (state.resources ? renderRegistrationConnected(state) : html`${state.acceptance ? html`<div class="stack">${renderAcceptance(state)}</div>` : ''}${renderRegistration(state)}`)

/** The offer is the one card that is urgent while something in it still needs the student: an answer, or a task it opened. */
const offerIsUrgent = (state) => Boolean(state.acceptance) && noticesFor(state).some((notice) => notice.level !== 'expired')

/** A secondary card, shown in full only when it is the urgent one or the student opened it; otherwise one line that opens it. */
const collapsible = (state, id, title, card, urgent = false) => {
  const open = urgent || Boolean(state.homeOpen?.[id])
  const toggle = (label) => html`<p class="row">${button({ label: label, kind: 'quiet', data: { action: 'home-toggle', card: id }, attributes: { 'aria-expanded': String(open), 'aria-controls': `home-card-${id}` } })}</p>`
  return html`<div id="home-card-${id}" data-home-card="${id}" data-open="${String(open)}">${open ? html`${card}${urgent ? '' : toggle(acceptanceView(state, 'home.hide', { title }))}` : toggle(acceptanceView(state, 'home.show', { title }))}</div>`
}

export const renderHome = (state) => {
  const move = nextMoveFor(state)
  const mine = state.proposals.filter((p) => p.subjectIsYou)
  const urgentOffer = offerIsUrgent(state)
  const requests = html`<section class="card" aria-labelledby="open-title">
      <h2 id="open-title">${acceptanceView(state, 'home.requests')}</h2>
      ${mine.length ? html`<ul class="plain">${mine.map((p) => html`<li class="request-row">
        <span><strong>${p.title}</strong><small>${statusLine(p)}</small></span>${statusChip(p)}
      </li>`)}</ul>` : html`<p class="muted">${acceptanceView(state, 'home.requestsEmpty')}</p>`}
    </section>`
  return html`<div class="stack">
    <section class="card card--hero" aria-labelledby="next-title">
      <p class="eyebrow">${acceptanceView(state, 'home.eyebrow')}</p>
      <h1 id="next-title">${move.title}</h1>
      <p>${move.detail}</p>
      <div class="row">
        ${move.action?.route && html`${button({ label: move.action.label, kind: 'primary', data: { action: 'navigate', route: move.action.route } })}`}
        ${move.action?.ask && html`${button({ label: move.action.label, kind: 'primary', data: { action: 'ask-preset', text: move.action.ask } })}`}
        ${button({ label: acceptanceView(state, 'home.why'), data: { action: 'open-drawer', topic: 'next-move' } })}
        ${consentChip(move.scopes)}
      </div>
    </section>
    ${renderDueBanner(state)}
    ${state.acceptance && collapsible(state, 'offer', acceptanceText(state, 'offer.short'), renderAcceptance(state, { steps: true }), urgentOffer)}
    <div class="grid">
      ${collapsible(state, 'today', scheduleMessage(state, 'home.today'), renderTodayCard(state))}
      ${collapsible(state, 'events', acceptanceText(state, 'registration.short'), renderRegistration(state, { compact: true }))}
    </div>
    ${collapsible(state, 'requests', acceptanceText(state, 'home.requests'), requests)}
  </div>`
}

export const renderRequests = (state) => {
  const mine = state.proposals.filter((p) => p.subjectIsYou).slice().reverse()
  return html`<div class="stack">
    <header><h1>Your requests</h1></header>
    ${mine.length ? mine.map((p) => html`<article class="card" aria-labelledby="req-${p.id}">
      <div class="row row--between"><h2 id="req-${p.id}">${p.title}</h2>${statusChip(p)}</div>
      <p>${statusLine(p)}</p>
      ${p.closedReason && html`<p class="notice notice--warn">${REQUEST_ERRORS[p.closedReason].message} ${ERRORS[p.closedReason].action}</p>`}
      <h3>Plan</h3><ul>${p.plan.map((step) => html`<li>${step}</li>`)}</ul>
      <h3>Effect</h3>${renderImpact(p.impact)}
      <h3>Timeline</h3>${renderTimeline(p.timeline)}
      <div class="row">
        ${button({ label: 'Why this approval?', data: { action: 'open-drawer', topic: 'proposal', ref: p.id } })}
        ${p.status === 'pending' && html`${button({ label: 'Withdraw request', kind: 'quiet', data: { action: 'withdraw', id: p.id } })}`}
      </div>
    </article>`) : html`<section class="card"><p>No requests yet.</p>
      ${button({ label: 'Switch programs', kind: 'primary', data: { action: 'ask-preset', text: 'Switch me to computer science and graduate by May 2029' } })}</section>`}
  </div>`
}
