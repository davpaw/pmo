import { button, createFormatters, decisionCard, html, raw, statusPill } from '@highered/shared-ui'
import { BASE_ERRORS, OUTCOME, chip } from '@highered/ui-kernel'
import { REQUEST_ERRORS } from '@highered/ui-requests'
import { decisionMessage, plainOf } from './decisions-copy.js'
import { SMALL_COUNT, ageOf, byDue, dueIn, fromDemoProposal, fromServerProposal, isBanded } from './decisions-model.js'
import { programsData, reviewProposal } from './data.js'

const ERRORS = { ...BASE_ERRORS, ...REQUEST_ERRORS }
const REASON_LIMITS = Object.freeze({ maxlength: 500, minlength: 3 })

/**
 * The curriculum committee's and the dean's Decisions screen (step 8.21.10): the requests waiting on the role, each with
 * how many students it newly affects, the program and course, who asked, why the review rule sent it here, and when a
 * decision is due. A request opens to its effect on students and the logging notice before the plan; a decision needs a
 * reason and the person's own confirmation. The assistant's summary and proposed reason are drafts that fill nothing in
 * until the person asks, and decide nothing. It draws the same shape from a demonstration proposal or from the server's
 * inbox; a field the source does not hold is shown as not provided, never invented.
 */
const messenger = (state) => {
  const m = (id, values) => decisionMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const plain = (marker) => plainOf(marker)
  const number = (value) => plain(format.number(value))
  const countText = (value, { start = false } = {}) => (value === null ? m('count.unknown') : isBanded(value) ? m(start ? 'count.bandStart' : 'count.band', { count: number(SMALL_COUNT) }) : m('count.students', { count: value }))
  const dateText = (at) => plain(format.dateTime(new Date(at).toISOString(), { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))
  const relative = (offset) => plain(format.relativeTime(offset.value, offset.unit, { numeric: 'always' }))
  const roleText = (role) => (role ? m(`role.${role}`) : m('count.unknown'))
  return { m, plain, number, countText, dateText, relative, roleText, format }
}

const safeId = (value) => String(value).replace(/[^A-Za-z0-9_-]/g, '-')
const heading = (level, id, label) => html`${raw(`<h${level} id="${id}">`)}${label}${raw(`</h${level}>`)}`

const ROLES = ['curriculum-lead', 'curriculum-committee', 'dean']
/** A role we have a name for, in the person's language; any other value is a record and is shown as held. */
const roleKnown = (m, role) => (ROLES.includes(role) ? plainOf(m(`role.${role}`)) : role)

/** Why the review rule sent this request to this role, as one whole message. */
export const routeReason = (state, item) => {
  const { m, plain, countText } = messenger(state)
  if (item.threshold !== null && item.escalated !== null) {
    if (item.threshold === 0 && item.escalated) return m('route.everyChange')
    return m(item.escalated ? 'route.atOrAbove' : 'route.below', { affected: plain(countText(item.affected)), threshold: plain(m('detail.thresholdCount', { count: item.threshold })) })
  }
  if (item.reviewerRole === 'dean') return m('route.dean')
  if (item.reviewerRole === 'curriculum-committee') return m('route.committee')
  return m('route.unknown')
}

const dueChip = (state, item, now) => {
  const { m, relative, dateText } = messenger(state)
  const due = dueIn(item, now)
  if (!due) return statusPill({ label: m('row.dueUnknown'), tone: 'neutral' })
  return statusPill({ label: due.overdue ? m('row.overdue', { date: dateText(item.dueAt) }) : m('row.due', { date: dateText(item.dueAt), relative: relative(due) }), tone: due.overdue ? 'danger' : 'warn' })
}

/** The lines a row shows: what kind of change, where, who asked, how many are affected, why it came here and how long it has waited. */
const rowLines = (state, item, now) => {
  const { m, plain, countText, relative, roleText } = messenger(state)
  const age = ageOf(item, now)
  return html`<small>${m('row.kind', { kind: plain(m(`kind.${item.kind}`)) })}
    ${item.program ? html`<br>${m('row.program', { program: item.program })}` : ''}${item.course ? html`<br>${m('row.course', { course: item.course })}` : ''}${item.reference ? html`<br>${m('row.reference', { reference: item.reference })}` : ''}
    <br>${m('row.affected', { affected: plain(countText(item.affected)) })}
    ${item.askedBy ? html`<br>${m('row.askedBy', { who: roleKnown(m, item.askedBy) })}` : ''}
    <br>${m('row.route', { reason: plain(routeReason(state, item)) })}
    ${item.pending ? html`<br>${age ? (age.value === 0 ? m('row.ageNew') : m('row.age', { age: relative(age) })) : m('row.ageUnknown')}` : ''}</small>`
}

const rowHead = (item) => html`<strong>${item.program ?? item.title}</strong>`

const figures = (state, item) => {
  const { m, plain, number, countText } = messenger(state)
  const rows = [['detail.students', item.figures.students], ['detail.completed', item.figures.alreadyCompleted], ['detail.newly', item.figures.newlyRequired]].filter(([, value]) => value !== null)
  const threshold = item.threshold === null ? null : item.threshold === 0 ? m('detail.thresholdEvery') : m('detail.thresholdCount', { count: item.threshold })
  return html`<dl class="impact">${rows.map(([label, value]) => html`<div><dt>${m(label)}</dt><dd>${countText(value, { start: true })}</dd></div>`)}${threshold ? html`<div><dt>${m('detail.threshold')}</dt><dd>${threshold}</dd></div>` : ''}</dl>
    ${rows.length ? html`<p class="muted">${m('detail.effectNote', { count: number(SMALL_COUNT) })}</p>` : html`<p class="muted">${m('detail.none')}</p>`}`
}

const effectLines = (state, item) => {
  const { m } = messenger(state)
  const lines = item.effects.map((effect) => (effect.kind === 'record' && effect.note
    ? html`<li>${m('detail.effect.record', { note: effect.note })}</li>`
    : effect.kind === 'outbox' && effect.recipient ? html`<li>${m('detail.effect.outbox', { recipient: effect.recipient, system: effect.system ?? '', target: effect.target ?? '' })}</li>` : ''))
  return lines.some(Boolean) ? html`<ul class="plain">${lines}</ul>` : item.source === 'server' ? html`<p class="muted">${m('detail.effectNone')}</p>` : ''
}

/** The assistant's draft: where the request stands, why it came here, a summary, and a proposed decision and reason. It fills nothing in and decides nothing. */
const draft = (state, item, level) => {
  const { m, plain, countText, dateText, roleText } = messenger(state)
  const reviewer = roleText(item.reviewerRole)
  const reason = item.affected !== null ? plain(m('draft.reasonApprove', { affected: plain(countText(item.affected)) })) : null
  return html`<section class="card" aria-labelledby="draft-${safeId(item.id)}" data-assistant-draft>${heading(level, `draft-${safeId(item.id)}`, m('draft.heading'))}
    <p class="notice">${m('draft.status')}</p>
    <p>${item.requestedAt !== null ? m('draft.stands', { reviewer: plain(reviewer), date: dateText(item.requestedAt) }) : m('draft.standsUnknown', { reviewer: plain(reviewer) })}</p>
    <p>${m('draft.summary', { change: item.change ?? plain(m('detail.none')), affected: plain(countText(item.affected)), rule: plain(routeReason(state, item)) })}</p>
    ${heading(level + 1, `propose-${safeId(item.id)}`, m('draft.proposeHeading'))}
    ${reason ? html`<p>${m('draft.proposeApprove')}</p><blockquote data-draft-reason>${reason}</blockquote>
      ${button({ label: m('draft.use'), data: { action: 'programs-use-draft', reason } })}` : html`<p>${m('draft.proposeNone')}</p>`}
  </section>`
}

const planSections = (state, item) => {
  const { m, plain } = messenger(state)
  const sections = []
  if (item.plan.length) sections.push({ title: plain(m('detail.plan')), items: item.plan })
  if (item.rationale.length) sections.push({ title: plain(m('detail.why')), items: item.rationale })
  if (item.trace.length) sections.push({ title: plain(m('detail.trace')), body: html`<ul class="plain">${item.trace.map((entry) => html`<li>${chip(...(OUTCOME[entry.outcome] ?? [entry.outcome, 'neutral']))} ${entry.rule}</li>`)}</ul>` })
  if (item.sources.length) sections.push({ title: plain(m('detail.sources')), items: item.sources })
  return sections
}

/** One request opened: effect on students first, then the logging notice, then the draft, with the plan collapsed behind them; a decision form needs a reason. */
export const decisionDetail = (state, item, { form, idPrefix = 'detail', headingLevel = 2, now = Date.now() } = {}) => {
  const { m, plain, dateText, roleText } = messenger(state)
  const decidedBy = item.decision && html`<div class="notice"><strong>${m('detail.decision', { who: item.decision.by ?? '', reason: item.decision.reason ?? '' })}</strong></div>`
  return decisionCard({
    id: idPrefix, title: item.title ?? item.program, headingLevel, status: undefined,
    summary: item.requestedAt === null ? m('detail.none') : m('detail.requested', { date: dateText(item.requestedAt) }),
    body: html`${decidedBy ?? ''}
      <section aria-labelledby="effect-${idPrefix}">${heading(headingLevel + 1, `effect-${idPrefix}`, m('detail.effectHeading'))}
        ${item.change ? html`<p><strong>${m('detail.change')}:</strong> ${item.change}</p>` : ''}${figures(state, item)}${effectLines(state, item)}
        <p>${m('row.route', { reason: plain(routeReason(state, item)) })}</p></section>
      <p class="notice" role="status" data-logging-notice>${m('detail.logged')}</p>
      ${item.pending ? draft(state, item, headingLevel + 1) : ''}`,
    open: false, detailsLabel: m('detail.more'), sections: planSections(state, item),
    withForm: item.pending && Boolean(form),
    form: form ? { ...REASON_LIMITS, ...form.form } : null, reasonId: `${idPrefix}-reason`, reasonName: form?.reasonName ?? 'reason', reasonLabel: m('decide.reason'),
    note: html`<p class="muted">${m('decide.confirm')}</p><p class="muted" id="${idPrefix}-ask-note">${m('decide.askUnavailable')}</p>`,
    actions: [
      { id: 'approve', label: m('decide.approve'), kind: 'approve' }, { id: 'reject', label: m('decide.decline'), kind: 'decline' },
      { id: 'ask', label: m('decide.ask'), disabled: true, title: plain(m('decide.askUnavailable')) },
      ...(item.source === 'demo' ? [{ id: 'trace', label: m('decide.trace'), data: { action: 'open-drawer', topic: 'proposal', ref: item.id } }] : []),
    ],
  })
}

const demoRow = (state, item, now) => {
  const { m } = messenger(state)
  return html`<li><button type="button" class="queue-item" data-action="select-proposal" data-id="${item.id}" aria-label="${m('row.open')}: ${item.program ?? item.title}" ${item.id === state.selectedProposalId ? raw('aria-current="true"') : ''}>
    <span>${rowHead(item)}${rowLines(state, item, now)}</span>${item.pending ? dueChip(state, item, now) : statusPill({ label: m('row.decided'), tone: 'neutral' })}
  </button></li>`
}

/** What a request looks like, drawn from the first open revision, so an empty inbox still shows the reader what arrives. Never selectable. */
const exampleItem = (state, now) => {
  const first = programsData().reviewQueue(state.reviewRules)[0]
  const report = first ? programsData().impactReport(first.id, state.reviewRules) : null
  if (!report) return null
  const item = fromDemoProposal(reviewProposal({ id: 'example', report, now: new Date(now - 3 * 3_600_000).toISOString() }))
  return { ...item, pending: true }
}

const accessDenied = (state, item) => {
  const error = ERRORS[state.access.code] ?? BASE_ERRORS.NOT_AVAILABLE ?? { title: state.access.code, message: '', action: '' }
  return html`<div class="card answer--blocked" role="alert"><h2>${error.title}</h2><p>${error.message}</p><p class="muted">${error.action}</p></div>`
}

/** The demonstration screen: the proposals waiting on the signed-in role. */
export const renderProgramsDecisions = (state, { now = Date.now() } = {}) => {
  const { m } = messenger(state)
  const mine = (state.proposals ?? []).filter((p) => p.approverRole === state.role && p.kind === 'requirement-change').map(fromDemoProposal)
  const waiting = byDue(mine.filter((item) => item.pending)), decided = mine.filter((item) => !item.pending)
  const selected = mine.find((item) => item.id === state.selectedProposalId)
  const example = waiting.length ? null : exampleItem(state, now)
  return html`<div class="split" data-programs-decisions="demo">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">${m('queue.title')}</h1>
      <p role="status" class="count">${m('queue.count', { count: waiting.length })}</p>
      <p class="muted">${m('queue.demo')}</p>
      <p class="notice" data-opening-notice>${m('queue.opening')}</p>
      ${waiting.length ? html`<ul class="plain" aria-label="${m('queue.listLabel')}">${waiting.map((item) => demoRow(state, item, now))}</ul>`
        : html`<p class="muted">${m('queue.empty')}</p><p>${m('queue.intro')}</p>${example ? html`<section class="card" aria-labelledby="example-title" data-decision-example><h2 id="example-title">${m('queue.exampleHeading')}</h2><p class="muted">${m('queue.exampleNote')}</p><p>${rowHead(example)} ${dueChip(state, example, now)}</p>${rowLines(state, example, now)}</section>` : ''}`}
      ${decided.length ? html`<h2 class="small">${m('queue.decided')}</h2><ul class="plain" aria-label="${m('queue.decidedLabel')}">${decided.map((item) => demoRow(state, item, now))}</ul>` : ''}
    </section>
    <section class="detail" aria-label="${m('detail.heading')}">${selected
      ? (state.access?.proposalId === selected.id && state.access.outcome === 'denied' ? accessDenied(state, selected)
        : decisionDetail(state, selected, { form: { form: { kind: 'decide', data: { id: selected.id } }, reasonName: 'reason' }, now }))
      : html`<div class="card"><p class="muted">${m('detail.empty')}</p><p class="muted">${m('detail.logged')}</p></div>`}</section>
  </div>`
}

/**
 * The connected screen: the platform inbox's requests, each opened as a card (the server holds no "selected" request).
 * `proposals` are the server's proposals already limited to program ones; `decisions` is true only when the read is current,
 * so a stale or partial read never offers a decision.
 */
export const renderServerDecisions = (state, proposals, { decisions = false, now = Date.now() } = {}) => {
  const { m } = messenger(state)
  const items = proposals.map(fromServerProposal)
  const waiting = byDue(items.filter((item) => item.pending)), decided = items.filter((item) => !item.pending)
  const card = (item) => html`<li class="card" data-request="${item.id}"><p>${rowHead(item)} ${item.pending ? dueChip(state, item, now) : statusPill({ label: m('row.decided'), tone: 'neutral' })}</p>${rowLines(state, item, now)}
    ${decisionDetail(state, item, { idPrefix: `programs-${safeId(item.id)}`, headingLevel: 3, now, form: decisions && item.revision ? { form: { kind: 'programs-decision', data: { id: item.id, revision: item.revision } }, reasonName: 'rationale' } : null })}</li>`
  return html`<div data-programs-decisions="server">
    <h2 class="small">${m('queue.title')}</h2>
    <p role="status" class="count">${m('queue.count', { count: waiting.length })}</p>
    <p class="muted">${m('queue.connected')}</p><p class="notice" data-opening-notice>${m('queue.opening')}</p>
    ${waiting.length ? html`<ul class="plain stack" aria-label="${m('queue.listLabel')}">${waiting.map(card)}</ul>` : html`<p class="muted">${decisions ? m('queue.empty') : m('queue.unavailable')}</p>${decisions ? html`<p>${m('queue.intro')}</p>` : ''}`}
    ${decided.length ? html`<h2 class="small">${m('queue.decided')}</h2><ul class="plain stack" aria-label="${m('queue.decidedLabel')}">${decided.map(card)}</ul>` : ''}
  </div>`
}
