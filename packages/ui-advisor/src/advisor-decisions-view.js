import { button, createFormatters, decisionCard, html, raw, statusPill } from '@highered/shared-ui'
import { BASE_ERRORS, OUTCOME, chip, renderTimeline } from '@highered/ui-kernel'
import { REQUEST_ERRORS, renderImpact, statusChip } from '@highered/ui-requests'
import { advisorMessage, plainOf } from './advisor-copy.js'
import { ADVISOR_SORTS, ADVISOR_TABS } from './advisor-queue-part.js'

const ERRORS = { ...BASE_ERRORS, ...REQUEST_ERRORS }
const DEFAULT_VIEW = { tab: 'pending', sort: 'due', kind: 'all' }

/** The record's due text ("2h", "1d") as a count and a unit; anything else is not guessed at. */
export const dueOf = (due) => {
  const match = /^(\d+)([hd])$/.exec(String(due ?? ''))
  return match ? { count: Number(match[1]), unit: match[2] === 'h' ? 'hours' : 'days', hours: Number(match[1]) * (match[2] === 'h' ? 1 : 24) } : null
}

const sorters = {
  due: (a, b) => (dueOf(a.due)?.hours ?? Infinity) - (dueOf(b.due)?.hours ?? Infinity),
  kind: (a, b) => a.kind.localeCompare(b.kind) || (dueOf(a.due)?.hours ?? Infinity) - (dueOf(b.due)?.hours ?? Infinity),
}

const row = (state, p) => {
  const m = (id, values) => advisorMessage(state, id, values)
  const due = dueOf(p.due)
  const effect = p.impact?.graduation !== undefined && p.impact?.aid !== undefined
  return html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${p.id}" ${p.id === state.selectedProposalId ? raw('aria-current="true"') : ''}>
    <span><strong>${p.title}</strong><small>${p.subjectName}<br>${m('row.kind', { kind: plainOf(m(`kind.${p.kind}`)) })}${p.trace?.[0] ? html`<br>${m('row.rule', { rule: p.trace[0].rule })}` : ''}${p.rationale?.[0] ? html`<br>${m('row.standing', { standing: p.rationale[0] })}` : ''}${effect ? html`<br>${m('row.effect', { graduation: p.impact.graduation, aid: p.impact.aid })}` : ''}</small></span>
    ${p.status === 'pending'
      ? statusPill({ label: plainOf(due ? m(`row.due.${due.unit}`, { count: due.count }) : p.due ?? ''), tone: 'warn' })
      : statusChip(p)}${p.status === 'pending' && due?.unit === 'hours' ? html`<small>${m('row.soon')}</small>` : ''}
  </button></li>`
}

const suggestion = (state, p) => {
  const m = (id, values) => advisorMessage(state, id, values)
  return html`<section class="card" aria-labelledby="advisor-summary-${p.id}"><h3 id="advisor-summary-${p.id}">${m('summary.heading')}</h3>
    <p class="notice">${m('summary.status')}</p>
    <h4>${m('summary.request')}</h4><p>${p.plan?.[0] ?? p.title}</p>
    <h4>${m('summary.rule')}</h4><p>${p.trace?.[0]?.rule ?? ''}</p>
    <h4>${m('summary.effect')}</h4>${renderImpact(p.impact ?? {})}
    <h4>${m('summary.reply')}</h4><p>${m(p.trace?.every((item) => item.outcome === 'pass') ? 'summary.replyApprove' : 'summary.replyReview')}</p></section>`
}

const detail = (state, p) => {
  const m = (id, values) => advisorMessage(state, id, values)
  if (state.access?.proposalId === p.id && state.access.outcome === 'denied') {
    const error = ERRORS[state.access.code]
    return html`<div class="card answer--blocked" role="alert"><h2>${error.title}</h2>
      <p>${state.access.code === 'CONSENT_REQUIRED' ? `${p.subjectName} has not allowed staff to open their academic plan.` : error.message}</p>
      <p class="muted">${state.access.code === 'CONSENT_REQUIRED' ? 'The attempt was logged and the student can see it.' : error.action}</p></div>`
  }
  const format = createFormatters(state.preferences)
  const pending = p.status === 'pending'
  return decisionCard({
    id: 'detail', title: p.title, headingLevel: 2, status: undefined,
    summary: html`${m('detail.requested', { name: p.subjectName, date: plainOf(format.dateTime(p.requestedAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) })}`,
    open: true, detailsLabel: m('detail.more'),
    body: html`${statusChip(p)}${p.closedReason && html`<p class="notice notice--warn">${ERRORS[p.closedReason].message}</p>`}
      ${p.decision && html`<div class="notice"><strong>${p.decision.by}</strong>: ${p.decision.reason}</div>`}
      <p class="muted" role="status">${m('detail.logged')}</p>${suggestion(state, p)}`,
    sections: [
      { title: 'Plan', items: p.plan, ordered: false },
      { title: 'Why', items: p.rationale },
      { title: 'Policy', body: html`<ul class="plain">${p.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}</li>`)}</ul>` },
      { title: 'History', body: renderTimeline(p.timeline, state.preferences) },
    ],
    withForm: pending, form: { kind: 'decide', data: { id: p.id }, maxlength: 500 }, reasonId: 'reason', reasonLabel: m('decide.reason'),
    actions: [
      { id: 'approve', label: m('decide.approve'), kind: 'approve' }, { id: 'reject', label: m('decide.decline'), kind: 'decline' },
      { id: 'trace', label: m('decide.trace'), data: { action: 'open-drawer', topic: 'proposal', ref: p.id } },
    ],
  })
}

/** The advisor's decision queue: rows that say what, why and when, sorted and filtered, and a request detail with a labelled suggestion. */
export const renderAdvisorDecisions = (state) => {
  const m = (id, values) => advisorMessage(state, id, values)
  const view = { ...DEFAULT_VIEW, ...state.advisorQueue }
  const mine = state.proposals.filter((p) => p.approverRole === state.role)
  const pending = mine.filter((p) => p.status === 'pending')
  const kinds = [...new Set(mine.map((p) => p.kind))]
  const shown = mine.filter((p) => (view.tab === 'pending') === (p.status === 'pending') && (view.kind === 'all' || p.kind === view.kind)).sort(sorters[view.sort] ?? sorters.due)
  const selected = mine.find((p) => p.id === state.selectedProposalId)
  const select = (label, change, current, options) => html`<label style="display:flex;flex-direction:column;gap:var(--space-1);min-width:0;max-width:100%">${m(label)}<select style="max-width:100%" data-change="${change}">${options.map(([id, text]) => html`<option value="${id}" ${id === current ? raw('selected') : ''}>${text}</option>`)}</select></label>`
  const empty = view.tab === 'pending' ? 'queue.emptyPending' : 'queue.emptyDecided'
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">${m('queue.title')} <span class="count">${pending.length}</span></h1>
      <div class="row">${ADVISOR_TABS.map((tab) => button({ label: m(tab === 'pending' ? 'queue.tabPending' : 'queue.tabDecided'), data: { action: 'advisor-queue-tab', tab, pressed: String(view.tab === tab) } }))}</div>
      <div class="row">${select('queue.sort', 'advisor-queue-sort', view.sort, ADVISOR_SORTS.map((id) => [id, m(`sort.${id}`)]))}${select('queue.kind', 'advisor-queue-kind', view.kind, [['all', m('kind.all')], ...kinds.map((id) => [id, m(`kind.${id}`)])])}</div>
      ${shown.length ? html`<ul class="plain">${shown.map((p) => row(state, p))}</ul>` : html`<p class="muted">${m(mine.some((p) => (view.tab === 'pending') === (p.status === 'pending')) ? 'queue.emptyFilter' : empty)}</p>`}
    </section>
    <section class="detail" aria-label="Request detail">${selected ? detail(state, selected) : html`<div class="card"><p class="muted">${m('detail.empty')}</p></div>`}</section>
  </div>`
}
