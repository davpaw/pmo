import { createFormatters, decisionCard, html, raw } from '@highered/shared-ui'
import { money, renderTimeline } from '@highered/ui-kernel'
import { queueMessage, plainOf } from './aid-queue-copy.js'
import { QUEUE_FILTERS, QUEUE_SORTS } from './aid-queue-part.js'
import { COST_OF_ATTENDANCE, packageAid, stageChipFor, renderPackage, queueButton } from '@highered/ui-lifecycle'

const AID_GROUPS = Object.freeze([
  ['to-package', ['needs-package', 'on-hold']],
  ['offered', ['offered']],
  ['decided', ['accepted', 'declined']],
])
const FILTER_STATUSES = Object.freeze({ 'needs-package': ['needs-package'], 'on-hold': ['on-hold'], offered: ['offered'], decided: ['accepted', 'declined'] })
const STATUS_ORDER = ['needs-package', 'on-hold', 'offered', 'accepted', 'declined']
/** When the aid case began waiting: the admission decision, else the last timeline entry. Records only; no value is invented. */
const waitingSince = (app) => app.decision?.at ?? app.timeline.at(-1)?.at ?? null
const sorters = {
  waiting: (a, b) => String(waitingSince(a) ?? '~').localeCompare(String(waitingSince(b) ?? '~')),
  need: (a, b) => b.need - a.need,
  status: (a, b) => STATUS_ORDER.indexOf(a.aid.status) - STATUS_ORDER.indexOf(b.aid.status),
}

const renderAssumptions = (state, app) => {
  const m = (id, values) => queueMessage(state, id, values)
  const format = createFormatters(state.preferences)
  return html`<section aria-labelledby="aid-assumptions-${app.id}"><h4 id="aid-assumptions-${app.id}">${m('assume.heading')}</h4><ul>
    <li>${m('assume.coa', { amount: plainOf(format.currency(COST_OF_ATTENDANCE)) })}</li>
    <li>${m('assume.need', { amount: plainOf(format.currency(app.need)) })}</li>
    <li>${m('assume.gpa', { gpa: plainOf(format.number(app.gpa, { minimumFractionDigits: 1, maximumFractionDigits: 1 })) })}</li>
    <li>${m('assume.rules')}</li></ul><p class="muted">${m('assume.confirm')}</p></section>`
}

export const renderAidDetail = (state, app) => {
  const pkg = app.aid.package || packageAid(app)
  const open = ['needs-package', 'on-hold'].includes(app.aid.status) && app.offer.status !== 'declined'
  return decisionCard({
    id: 'aid-detail', title: app.name, headingLevel: 2, status: (([label, tone]) => ({ label, tone }))(stageChipFor(app)),
    body: html`<dl class="impact">
      <div><dt>Cost of attendance</dt><dd>${money(COST_OF_ATTENDANCE)}</dd></div>
      <div><dt>Financial need</dt><dd>${money(app.need)}</dd></div>
      <div><dt>Grade average</dt><dd>${app.gpa.toFixed(1)}</dd></div>
    </dl>
    <h3>${app.aid.package ? 'Package released' : 'Proposed package'}</h3>
    ${renderPackage(pkg)}
    ${app.aid.package ? '' : renderAssumptions(state, app)}
    ${app.aid.status === 'on-hold' && html`<p class="notice notice--warn">Held: ${app.aid.note}</p>`}
    ${['accepted', 'declined'].includes(app.aid.status) && html`<p class="notice">The student ${app.aid.status === 'declined' ? 'declined aid' : app.aid.loanAccepted ? 'accepted everything, including the loan' : 'accepted the grant and scholarship, not the loan'}.</p>`}
    <p class="muted">Amounts reach the student only in their account. Email and text carry none.</p>
    ${renderTimeline(app.timeline)}`,
    withForm: open, form: { kind: 'aid-release', data: { id: app.id }, maxlength: 500 },
    reasonId: `aid-note-${app.id}`, reasonName: 'note', reasonLabel: 'Reason (kept in the record)',
    actions: [{ id: 'release', label: 'Release the package', kind: 'approve' }, { id: 'hold', label: 'Hold for review', kind: 'decline' }],
  })
}

const row = (state, app) => {
  const m = (id, values) => queueMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const since = waitingSince(app)
  const open = ['needs-package', 'on-hold', 'offered'].includes(app.aid.status)
  const detail = html`${m('row.need', { amount: plainOf(format.currency(app.need)) })}<br>${m(`row.reason.${app.aid.status}`, { note: app.aid.note ?? '' })}
    ${open && since ? html`<br>${m('row.since', { date: plainOf(format.date(since)) })}` : ''}${open && app.offer.deadline ? html`<br>${m('row.due', { date: app.offer.deadline })}` : ''}`
  return queueButton(state, app, 'select-application', detail)
}

export const renderAidQueue = (state) => {
  const m = (id, values) => queueMessage(state, id, values)
  const view = state.aidQueue ?? { sort: 'waiting', filter: 'all' }
  const all = state.applications.filter((app) => app.aid.status !== 'none')
  const apps = all.filter((app) => view.filter === 'all' || FILTER_STATUSES[view.filter]?.includes(app.aid.status)).sort(sorters[view.sort] ?? sorters.waiting)
  const selected = all.find((app) => app.id === state.selectedApplicationId)
  const toPackage = all.filter((app) => ['needs-package', 'on-hold'].includes(app.aid.status) && app.offer.status !== 'declined').length
  const select = (name, change, current, options) => html`<label>${m(name)}<select data-change="${change}">${options.map((id) => html`<option value="${id}" ${id === current ? raw('selected') : ''}>${m(`${change === 'aid-queue-sort' ? 'sort' : 'filter'}.${id}`)}</option>`)}</select></label>`
  return html`<div class="split">
    <section class="queue" aria-labelledby="queue-title">
      <h1 id="queue-title">${m('queue.title')} <span class="count">${toPackage}</span></h1>
      <p class="muted">${m('queue.action')}</p><p class="muted">${m('queue.needMeaning')}</p>
      ${all.length > 0 && html`<div class="row">${select('queue.sort', 'aid-queue-sort', view.sort, QUEUE_SORTS)}${select('queue.filter', 'aid-queue-filter', view.filter, QUEUE_FILTERS)}</div>`}
      ${AID_GROUPS.map(([id, statuses]) => {
        const group = apps.filter((app) => statuses.includes(app.aid.status))
        return group.length > 0 && html`<h2 class="small">${m(`group.${id}`)}</h2><ul class="plain">${group.map((app) => row(state, app))}</ul>`
      })}
      ${all.length === 0 && html`<p class="muted">${m('queue.empty')}</p>`}
      ${all.length > 0 && apps.length === 0 && html`<p class="muted">${m('queue.none')}</p>`}
    </section>
    <section class="detail" aria-label="Aid detail">${selected ? renderAidDetail(state, selected) : html`<div class="card"><p class="muted">${m('queue.select')}</p></div>`}</section>
  </div>`
}
