import { button, html, statusPill } from '@highered/shared-ui'
import { moneyDecisionMessages } from './decisions-copy.js'

/**
 * The aid director's Decisions screen when it is connected: each request shows the facts the platform sends (what it is, what
 * raised it, the effect if approved, when it is due, who decides, and the reason once decided). The platform's inbox rows do not
 * name the person who proposed a change or the modeled effect against the impact gate, so those are shown as not stated and never
 * guessed. Approve and Decline stay on the existing decision form, which needs the director's reason (G-037).
 */
const OPEN = new Set(['awaiting_approval', 'approved'])

const reasonOf = (item) => {
  const approvals = Array.isArray(item.approvals) ? item.approvals : []
  const approved = [...approvals].reverse().find((entry) => typeof entry?.rationale === 'string' && entry.rationale.trim())
  const history = Array.isArray(item.history) ? item.history : []
  const refused = [...history].reverse().find((entry) => entry?.status === 'rejected' && typeof entry.detail === 'string' && entry.detail.trim())
  return refused?.detail.trim() || approved?.rationale.trim() || ''
}

const facts = (state, item, { messages, date, unit }) => {
  const m = (id, values) => messages.message(id, values)
  const unstated = m('facts.unstated')
  const kinds = (item.workUnitIds ?? []).map((id) => unit(String(id).replace(/^highered\./, ''))?.label ?? id)
  const notices = Array.isArray(item.effects) ? item.effects.map((entry) => entry?.notice).filter((notice) => typeof notice === 'string' && notice.trim()) : []
  const due = OPEN.has(item.status) && item.status === 'awaiting_approval' && Number.isFinite(Date.parse(item.expiresAt)) ? date(new Date(item.expiresAt)) : ''
  const deciders = [...new Set((item.decision?.requiredApprovals ?? []).map((entry) => entry?.role).filter(Boolean))]
  const row = (label, value, key) => html`<div><dt>${label}</dt><dd data-fact="${key}">${value}</dd></div>`
  return html`<dl class="api-facts" data-decision-facts>
    ${row(m('server.kind'), kinds.length ? kinds.join(', ') : unstated, 'kind')}
    ${row(m('facts.proposer'), item.proposedBy ?? unstated, 'proposer')}
    ${row(m('server.asked'), item.agentId ?? unstated, 'raised')}
    ${row(m('server.effect'), notices.length ? html`<ul>${notices.map((notice) => html`<li>${notice}</li>`)}</ul>` : unstated, 'effect')}
    ${row(m('facts.effect'), unstated, 'modeled')}
    ${item.status === 'awaiting_approval' ? row(m('facts.due'), due || unstated, 'due') : ''}
    ${row(m('facts.decides'), deciders.length ? deciders.join(', ') : unstated, 'decides')}
    ${item.status === 'awaiting_approval' ? '' : row(m('server.status'), item.status, 'status')}
  </dl>`
}

export const renderServerDecisions = (state, data, { items, card, unit }) => {
  const messages = moneyDecisionMessages(state)
  const m = (id, values) => messages.message(id, values)
  const zone = state?.preferences?.timeZone || 'UTC'
  const date = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeZone: zone }).format(value)
  const context = { messages, date, unit }
  const waiting = items.filter((item) => item.status === 'awaiting_approval')
  const approved = items.filter((item) => item.status === 'approved')
  const decided = items.filter((item) => !['awaiting_approval', 'approved'].includes(item.status))
  const open = [...waiting, ...approved]
  const withFacts = (item) => html`<div data-decision-row="${item.id}">${facts(state, item, context)}${card(item)}</div>`
  return html`<section class="stack" aria-labelledby="money-decisions-title" data-money-decisions="server">
    <h1 id="money-decisions-title">${m('title')}</h1>
    <p data-decisions-count aria-live="polite">${m('count', { count: waiting.length })}</p>
    <p class="muted">${m('source.server')}</p>
    <p>${m('intro')}</p>
    ${open.length ? open.map(withFacts) : html`<div data-decisions-empty><p>${m('empty')}</p>
      <ul>
        <li>${m('kind.thresholds')} ${button({ label: m('link.gate'), data: { action: 'navigate', route: 'impact-gate' } })} ${button({ label: m('link.eligibility'), data: { action: 'navigate', route: 'eligibility' } })}</li>
        <li>${m('kind.terms')} ${button({ label: m('link.terms'), data: { action: 'navigate', route: 'aid-terms' } })}</li>
      </ul></div>`}
    <h2>${m('decided.title')}</h2>
    ${decided.length ? html`<ul class="plain" data-decided-list>${decided.map((item) => html`<li><strong>${item.id}</strong> ${statusPill({ label: item.status, tone: item.status === 'rejected' ? 'danger' : 'neutral' })} ${reasonOf(item) ? html`<span>${reasonOf(item)}</span>` : ''}</li>`)}</ul>` : html`<p>${m('decided.none')}</p>`}
  </section>`
}
