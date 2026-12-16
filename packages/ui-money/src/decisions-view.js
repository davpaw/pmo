import { button, decisionCard, html, raw, statusPill } from '@highered/shared-ui'
import { SMALL_COUNT } from '@highered/aid-eligibility'
import { moneyDecisionMessages } from './decisions-copy.js'
import { plainOf } from './plain.js'

/**
 * The aid director's Decisions screen. It draws the director's queue from the demonstration proposals (the connected screen is
 * drawn in api.js from the server's fields). Each waiting request shows who proposed it, the change, the modeled effect against
 * the impact gate and when it is due; a decision needs the director's own reason and goes through the existing decide action.
 * The assistant can explain a request but has no way to decide it (G-037). Text is whole messages (G-036).
 */
const DAY = 86_400_000
const dueDate = (proposal) => {
  const days = /^(\d+)d$/.exec(String(proposal.due ?? ''))
  const at = Date.parse(proposal.requestedAt)
  return days && Number.isFinite(at) ? new Date(at + Number(days[1]) * DAY) : null
}

const facade = (state) => {
  const messages = moneyDecisionMessages(state)
  const m = (id, values) => messages.message(id, values)
  const number = (value, options) => new Intl.NumberFormat(messages.locale, options).format(value)
  const zone = state?.preferences?.timeZone || 'UTC'
  const date = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeZone: zone }).format(value)
  const dateTime = (value) => new Intl.DateTimeFormat(messages.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(value)
  return { m, number, date, dateTime }
}

/** The change a request makes, as one whole message from its numbers; a request without them shows its plan as the record holds it. */
export const changeText = (state, proposal) => {
  const { m, number } = facade(state)
  const money = proposal.money
  if (!money) return proposal.plan?.[0] ?? m('facts.unstated')
  const gpa = (value) => number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return m('change.text', { oldGpa: gpa(money.current.minGpa), oldPace: number(money.current.minPace), newGpa: gpa(money.proposed.minGpa), newPace: number(money.proposed.minPace) })
}

/** The modeled count against the gate; a count under the small-count limit is a floor, never exact. */
export const effectText = (state, proposal) => {
  const { m, number } = facade(state)
  const money = proposal.money
  if (!money) return m('facts.unstated')
  const common = { total: number(money.considered), limit: number(money.limitPct) }
  return typeof money.newlyAtRisk !== 'number' || (money.newlyAtRisk > 0 && money.newlyAtRisk < SMALL_COUNT) ? m('effect.floor', { ...common, floor: number(SMALL_COUNT) }) : m('effect.text', { ...common, count: money.newlyAtRisk })
}

const waiting = (state) => state.proposals.filter((p) => p.approverRole === state.role && p.status === 'pending').sort((a, b) => (dueDate(a) ?? Infinity) - (dueDate(b) ?? Infinity))

/** What the assistant says when asked what needs a decision: a summary and the reason it is flagged. It decides nothing. */
export const describeQueue = (state) => {
  const { m } = facade(state)
  const pending = waiting(state)
  const first = pending[0]
  return {
    title: plainOf(m('assistant.title', { count: pending.length })),
    lines: first ? [plainOf(m('assistant.line', { title: first.title, effect: plainOf(effectText(state, first)) }))] : [],
    action: { label: plainOf(m('title')), route: 'inbox' },
  }
}

const fact = (label, value, key) => html`<div><dt>${label}</dt><dd data-fact="${key}">${value}</dd></div>`

const facts = (state, proposal) => {
  const { m, date } = facade(state)
  const due = dueDate(proposal)
  return html`<dl class="api-facts" data-decision-facts>
    ${fact(m('facts.proposer'), proposal.proposedBy ?? m('facts.unstated'), 'proposer')}
    ${fact(m('facts.change'), changeText(state, proposal), 'change')}
    ${fact(m('facts.effect'), effectText(state, proposal), 'effect')}
    ${fact(m('facts.due'), due ? date(due) : m('facts.unstated'), 'due')}
  </dl>`
}

const statusOf = (state, proposal) => {
  const { m } = facade(state)
  const tone = { pending: 'warn', approved: 'ok', rejected: 'danger' }[proposal.status] ?? 'neutral'
  return { label: m(`status.${proposal.status}`), tone }
}

const detail = (state, proposal) => {
  const { m, dateTime } = facade(state)
  const pending = proposal.status === 'pending'
  const decision = proposal.decision
  return decisionCard({
    id: 'detail', title: proposal.title, headingLevel: 2, status: statusOf(state, proposal),
    summary: m('detail.requested', { when: dateTime(new Date(proposal.requestedAt)) }), subject: proposal.subjectName,
    body: html`${facts(state, proposal)}${!pending && decision ? html`<p data-decided-reason>${decidedLine(state, proposal)}</p>` : ''}`,
    withForm: pending, form: { kind: 'decide', data: { id: proposal.id }, maxlength: 500 }, reasonId: 'reason', reasonLabel: m('detail.reason'),
    note: html`<p class="muted">${m('detail.note')}</p>`,
    actions: [
      { id: 'approve', label: m('detail.approve'), kind: 'approve' }, { id: 'reject', label: m('detail.decline'), kind: 'decline' },
      { id: 'trace', label: m('detail.trace'), data: { action: 'open-drawer', topic: 'proposal', ref: proposal.id } },
    ],
  })
}

const decidedLine = (state, proposal) => {
  const { m } = facade(state)
  const decision = proposal.decision
  if (!decision) return m(`status.${proposal.status}`)
  return m(decision.decision === 'approve' ? 'decided.approved' : 'decided.rejected', { who: decision.by, reason: decision.reason || m('decided.noReason') })
}

export const renderMoneyDecisions = (state) => {
  const { m, date, dateTime } = facade(state)
  const pending = waiting(state)
  const decided = state.proposals.filter((p) => p.approverRole === state.role && p.status !== 'pending' && p.decision).sort((a, b) => Date.parse(b.decision.at ?? 0) - Date.parse(a.decision.at ?? 0))
  const selected = state.proposals.find((p) => p.id === state.selectedProposalId && p.approverRole === state.role)
  const row = (proposal) => {
    const due = dueDate(proposal)
    return html`<li class="card" data-decision-row="${proposal.id}">
      <button type="button" class="queue-item" data-action="select-proposal" data-id="${proposal.id}" ${proposal.id === state.selectedProposalId ? raw('aria-current="true"') : ''}><strong>${proposal.title}</strong></button>
      ${statusPill({ label: due ? m('row.due', { date: date(due) }) : m('facts.unstated'), tone: 'warn' })}
      ${facts(state, proposal)}
    </li>`
  }
  return html`<div class="stack" data-money-decisions>
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">${m('title')}</h1>
      <p data-decisions-count aria-live="polite">${m('count', { count: pending.length })}</p>
      <p class="muted">${m('source.demo')}</p>
      <p>${m('intro')}</p>
      ${pending.length ? html`<ul class="plain" aria-label="${m('list')}">${pending.map(row)}</ul>` : html`<div data-decisions-empty><p>${m('empty')}</p>
        <ul>
          <li>${m('kind.thresholds')} ${button({ label: m('link.gate'), data: { action: 'navigate', route: 'impact-gate' } })} ${button({ label: m('link.eligibility'), data: { action: 'navigate', route: 'eligibility' } })}</li>
          <li>${m('kind.terms')} ${button({ label: m('link.terms'), data: { action: 'navigate', route: 'aid-terms' } })}</li>
        </ul></div>`}
      <h2 class="small">${m('decided.title')}</h2>
      ${decided.length ? html`<ul class="plain" data-decided-list>${decided.map((proposal) => html`<li>${button({ label: proposal.title, data: { action: 'select-proposal', id: proposal.id } })} ${statusPill(statusOf(state, proposal))} <span>${decidedLine(state, proposal)}</span> <time datetime="${proposal.decision.at}">${dateTime(new Date(proposal.decision.at))}</time></li>`)}</ul>` : html`<p>${m('decided.none')}</p>`}
    </section>
    <section class="detail" aria-label="${m('detail.plan')}">${selected ? detail(state, selected) : pending.length ? html`<div class="card"><p class="muted">${m('detail.empty')}</p></div>` : ''}</section>
  </div>`
}
