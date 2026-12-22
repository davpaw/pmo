import { decisionCard, html, raw, statusPill } from '@highered/shared-ui'
import { renderTimeline } from '@highered/ui-kernel'
import { renderImpact, statusChip } from '@highered/ui-requests'
import { metricDimensionLabel, metricLocaleOf, metricOpLabel } from './metric-copy.js'
import { similarMetrics } from './data.js'
import { stewardMessage as m, stewardText as text } from './steward-copy.js'

/**
 * The data steward's Decisions screen (8.24.7). It reads the same proposals as the shared inbox but speaks to this role: the empty
 * state names metric proposals and reports, a metric proposal is read back as a definition, a privacy check and the catalog metrics
 * it may duplicate, and the sentence about a student's plan is not shown. Deciding is unchanged: the reason form posts to the existing
 * decide action, the proposer cannot decide their own proposal, and nothing here sends or records anything (G-037).
 */
const KINDS = Object.freeze({ 'metric-add': 'kind.metric', 'report-publish': 'kind.report' })
const CHECKS = Object.freeze({
  'It reads only a table and fields a metric may read': 'check.table',
  'Groups under five are hidden, so a figure cannot describe a small group': 'check.small',
  'The proposer cannot approve their own metric': 'check.own',
})

const listOf = (state, items) => new Intl.ListFormat(state.preferences?.locale ?? state.preferences?.language ?? 'en-US', { type: 'conjunction' }).format(items)

const definitionOf = (state, metric, locale) => {
  const split = metric.dimensions.length ? listOf(state, metric.dimensions.map((id) => metricDimensionLabel(locale, id))) : ''
  return html`<p>${m(state, `definition.${metric.measure}`, { table: metric.table, field: metric.valueField })}</p>
    ${metric.where.map((clause) => html`<p>${m(state, 'definition.where', { field: clause.field, op: metricOpLabel(locale, clause.op), values: listOf(state, clause.values.map(String)) })}</p>`)}
    ${split ? html`<p>${m(state, 'definition.split', { dimensions: split })}</p>` : ''}`
}

const readBackOf = (state, metric, locale) => {
  const split = metric.dimensions.length ? listOf(state, metric.dimensions.map((id) => metricDimensionLabel(locale, id))) : ''
  const values = { measure: text(state, `measure.${metric.measure}`), table: metric.table, dimensions: split }
  return html`<p>${m(state, split ? 'readBack.split' : 'readBack.plain', values)}</p>`
}

const checksOf = (state, trace) => html`<ul class="plain">${trace.map((item) => html`<li>${statusPill({ label: text(state, item.outcome === 'pass' ? 'check.pass' : 'check.fail'), tone: item.outcome === 'pass' ? 'ok' : 'warn' })} ${CHECKS[item.rule] ? m(state, CHECKS[item.rule]) : item.rule}</li>`)}</ul>`

const similarOf = (state, metric) => {
  const found = similarMetrics(metric)
  return found.length ? html`<ul class="plain">${found.map((item) => html`<li>${m(state, 'similar.item', item)}</li>`)}</ul>` : html`<p class="muted">${m(state, 'similar.none')}</p>`
}

const decidedNote = (state, p) => p.decision && html`<div class="notice">${m(state, p.decision.decision === 'approve' ? 'decision.approved' : 'decision.rejected', { by: p.decision.by, reason: p.decision.reason })}</div>`

const renderDetail = (state, p) => {
  const locale = metricLocaleOf(state), pending = p.status === 'pending', metric = p.kind === 'metric-add' ? p.metric : null
  const own = pending && p.proposerRole === state.role
  const sections = metric
    ? [
      { title: text(state, 'section.definition'), body: definitionOf(state, metric, locale) },
      { title: text(state, 'section.readBack'), body: readBackOf(state, metric, locale) },
      { title: text(state, 'section.privacy'), body: checksOf(state, p.trace) },
      { title: text(state, 'section.similar'), body: similarOf(state, metric) },
      { title: text(state, 'section.reason'), body: html`<p>${metric.rationale}</p>` },
    ]
    : [
      { title: text(state, 'section.plan'), items: p.plan, ordered: false },
      { title: text(state, 'section.why'), items: p.rationale },
      { title: text(state, 'section.impact'), body: renderImpact(p.impact) },
      { title: text(state, 'section.privacy'), body: checksOf(state, p.trace) },
      { title: text(state, 'section.history'), body: renderTimeline(p.timeline) },
    ]
  return decisionCard({
    id: 'detail', title: p.title, headingLevel: 2, status: null,
    summary: m(state, metric ? 'detail.metricBy' : 'detail.reportBy'), open: true, detailsLabel: text(state, 'detailsLabel'),
    body: html`${decidedNote(state, p)}${own ? html`<p class="notice notice--warn" role="status">${m(state, 'own.note')}</p>` : ''}`,
    sections,
    withForm: pending, form: { kind: 'decide', data: { id: p.id }, maxlength: 500 }, reasonId: 'reason', reasonLabel: text(state, 'reason.label'),
    note: html`<p class="muted">${m(state, 'reason.note')}</p>`,
    actions: [{ id: 'approve', label: text(state, 'approve'), kind: 'approve', disabled: own }, { id: 'reject', label: text(state, 'decline'), kind: 'decline', disabled: own }],
  })
}

export const renderStewardInbox = (state) => {
  const mine = state.proposals.filter((p) => p.approverRole === state.role)
  const pending = mine.filter((p) => p.status === 'pending'), decided = mine.filter((p) => p.status !== 'pending')
  const selected = mine.find((p) => p.id === state.selectedProposalId)
  const queueItem = (p) => html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${p.id}" ${p.id === state.selectedProposalId ? raw('aria-current="true"') : ''}>
    <span><strong>${p.title}</strong><small>${KINDS[p.kind] ? m(state, KINDS[p.kind]) : p.subjectName}</small></span>${p.status === 'pending' ? statusPill({ label: text(state, 'queue.due', { due: p.due }), tone: 'warn' }) : statusChip(p)}
  </button></li>`
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">${m(state, 'queue.title')} <span class="count">${pending.length}</span></h1>
      ${pending.length ? html`<ul class="plain">${pending.map(queueItem)}</ul>` : html`<p class="muted">${m(state, 'queue.empty')}</p>`}
      ${decided.length > 0 && html`<h2 class="small">${m(state, 'queue.decided')}</h2><ul class="plain">${decided.map(queueItem)}</ul>`}
    </section>
    <section class="detail" aria-label="${text(state, 'detail.label')}">${selected ? renderDetail(state, selected) : html`<div class="card"><p class="muted">${m(state, 'detail.select')}</p></div>`}</section>
  </div>`
}
