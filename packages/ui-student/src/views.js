import { html } from '@highered/shared-ui'
import { chip, renderTimeline, when } from '@highered/ui-kernel'
import {
  CONSENT_SCOPES, REQUEST_ERRORS, consentChip, fieldChips, renderImpact, scopeLabel, statusChip, statusLine,
} from '@highered/ui-requests'
import { scheduleMessage } from './schedule-copy.js'
import { QUESTIONS } from './data.js'
import { nextMoveFor } from './logic.js'
import { renderRegistration, renderSchedule, renderTodayCard } from './schedule-screen.js'
import { renderAcceptance } from './acceptance-view.js'
import { renderDueBanner, noticesFor } from './due-view.js'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'

export { renderSchedule }
/** The registration route: the whole Registration and important events widget. */
export const renderRegistrationRoute = (state) => renderRegistration(state)

/** The offer is the one card that is urgent while something in it still needs the student: an answer, or a task it opened. */
const offerIsUrgent = (state) => Boolean(state.acceptance) && noticesFor(state).some((notice) => notice.level !== 'expired')

/** A secondary card, shown in full only when it is the urgent one or the student opened it; otherwise one line that opens it. */
const collapsible = (state, id, title, card, urgent = false) => {
  const open = urgent || Boolean(state.homeOpen?.[id])
  const toggle = (label) => html`<p class="row"><button type="button" class="btn btn--quiet" data-action="home-toggle" data-card="${id}" aria-expanded="${String(open)}" aria-controls="home-card-${id}">${label}</button></p>`
  return html`<div id="home-card-${id}" data-home-card="${id}" data-open="${String(open)}">${open ? html`${card}${urgent ? '' : toggle(acceptanceView(state, 'home.hide', { title }))}` : toggle(acceptanceView(state, 'home.show', { title }))}</div>`
}

const question = (state, item) => {
  const lacks = !state.consent[item.needs] && item.needs !== 'ai-context:guidance'
  const scope = scopeLabel(item.needs)
  return html`<li><button type="button" class="question" data-action="ask-preset" data-text="${item.text}">${item.text}</button>
    ${lacks && html`<span class="chip chip--warn">${acceptanceView(state, 'home.needsPermission', { scope })}</span>
      <button type="button" class="btn btn--quiet" data-action="grant-and-ask" data-scope="${item.needs}" data-text="${item.text}">${acceptanceView(state, 'home.turnOnAndAsk', { scope })}</button>`}</li>`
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
      <p class="eyebrow">Your next move</p>
      <h1 id="next-title">${move.title}</h1>
      <p>${move.detail}</p>
      <div class="row">
        ${move.action?.route && html`<button type="button" class="btn btn--primary" data-action="navigate" data-route="${move.action.route}">${move.action.label}</button>`}
        ${move.action?.ask && html`<button type="button" class="btn btn--primary" data-action="ask-preset" data-text="${move.action.ask}">${move.action.label}</button>`}
        <button type="button" class="btn" data-action="open-drawer" data-topic="next-move">Why this first?</button>
        ${consentChip(move.scopes)}
      </div>
    </section>
    ${renderDueBanner(state)}
    ${state.acceptance && collapsible(state, 'offer', acceptanceText(state, 'offer.title'), renderAcceptance(state), urgentOffer)}
    <div class="grid">
      <section class="card" aria-labelledby="q-title">
        <h2 id="q-title">${acceptanceView(state, 'home.askTitle')}</h2>
        <ul class="questions">${QUESTIONS.map((item) => question(state, item))}</ul>
      </section>
      ${collapsible(state, 'today', scheduleMessage(state, 'home.today'), renderTodayCard(state))}
      ${collapsible(state, 'events', scheduleMessage(state, 'registration.title'), renderRegistration(state, { compact: true }))}
    </div>
    ${collapsible(state, 'requests', acceptanceText(state, 'home.requests'), requests)}
  </div>`
}

export const renderRequests = (state) => {
  const mine = state.proposals.filter((p) => p.subjectIsYou).slice().reverse()
  return html`<div class="stack">
    <header><h1>Your requests</h1><p class="muted">Anything that needs a person to approve appears here, with the reason and the effect.</p></header>
    ${mine.length ? mine.map((p) => html`<article class="card" aria-labelledby="req-${p.id}">
      <div class="row row--between"><h2 id="req-${p.id}">${p.title}</h2>${statusChip(p)}</div>
      <p>${statusLine(p)}</p>
      ${p.closedReason && html`<p class="notice notice--warn">${REQUEST_ERRORS[p.closedReason].message} ${ERRORS[p.closedReason].action}</p>`}
      <h3>Plan</h3><ul>${p.plan.map((step) => html`<li>${step}</li>`)}</ul>
      <h3>Effect</h3>${renderImpact(p.impact)}
      <h3>Timeline</h3>${renderTimeline(p.timeline)}
      <div class="row">
        <button type="button" class="btn" data-action="open-drawer" data-topic="proposal" data-ref="${p.id}">Why does this need approval?</button>
        ${p.status === 'pending' && html`<button type="button" class="btn btn--quiet" data-action="withdraw" data-id="${p.id}">Withdraw request</button>`}
      </div>
    </article>`) : html`<section class="card"><p>No requests yet.</p>
      <button type="button" class="btn btn--primary" data-action="ask-preset" data-text="Switch me to computer science and graduate by May 2029">Try: switch to computer science</button></section>`}
  </div>`
}


export const renderTrust = (state) => html`<div class="stack">
  <header><h1>Privacy and permissions</h1>
    <p class="muted">You decide what the assistant can use and who can open your record. Changes apply right away.</p></header>
  <section class="card" aria-labelledby="consent-title">
    <h2 id="consent-title">What the assistant may use</h2>
    <ul class="plain consent-list">
      ${CONSENT_SCOPES.map((scope) => {
        const on = Boolean(state.consent[scope.id])
        return html`<li class="consent">
          <div><strong id="label-${scope.id.replace(/[^a-z]/g, '-')}">${scope.label}</strong>
            <p>${scope.releases}</p><p class="muted">Never shared: ${scope.hidden}</p></div>
          <button type="button" class="switch" role="switch" aria-checked="${String(on)}" aria-labelledby="label-${scope.id.replace(/[^a-z]/g, '-')}" data-action="toggle-consent" data-scope="${scope.id}">
            <span class="switch-text">${on ? 'On' : 'Off'}</span></button>
        </li>`
      })}
    </ul>
    ${state.consentHistory.length > 0 && html`<details><summary>Permission history</summary>
      <ul class="plain">${state.consentHistory.map((item) => html`<li>${when(item.at)} · ${scopeLabel(item.scope)} turned ${item.enabled ? 'on' : 'off'}</li>`)}</ul></details>`}
  </section>
  <section class="card" aria-labelledby="saw-title">
    <h2 id="saw-title">What the assistant saw last time</h2>
    ${state.lastAI ? html`<p>Question: “${state.lastAI.question}”</p>
      <h3>Sent</h3><div class="chips">${fieldChips(state.lastAI.sent, 'ok')}</div>
      <h3>Held back</h3><div class="chips">${fieldChips(state.lastAI.withheld, 'neutral')}</div>`
      : html`<p class="muted">Ask a question and the exact fields used will appear here.</p>`}
  </section>
  <section class="card" aria-labelledby="log-title">
    <h2 id="log-title">Who opened your record</h2>
    <ol class="log">
      ${state.accessLog.map((entry) => html`<li>
        <div class="row row--between"><strong>${entry.actor}</strong>${chip(entry.outcome, entry.outcome.startsWith('denied') ? 'danger' : 'ok')}</div>
        <p>${entry.what}</p><p class="muted">Reason: ${entry.reason} · <time datetime="${entry.at}">${when(entry.at)}</time></p>
      </li>`)}
    </ol>
    <p class="notice">Health records are kept apart. Advisors, administrators and auditors cannot open them.</p>
  </section>
</div>`
