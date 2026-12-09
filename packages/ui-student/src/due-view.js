import { button, html, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { dueNotices } from './acceptance-model.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The pending due dates of an accepted offer, for the Registration and important events widget, the Home notice and the
 * assistant. It reads the same acceptance data as the Home card and shows it; nothing here sends or changes anything. The
 * level is carried by words and a glyph as well as colour, and every date and count goes through the shared Intl
 * formatters (G-036). Reminders outside the app are a later step.
 */
const TONE = { later: 'info', soon: 'warn', overdue: 'danger', expired: 'neutral' }
const GLYPH = { later: '○', soon: '▲', overdue: '■', expired: '×' }
const LABEL = { offer: 'due.offer', housing: 'task.housing', 'student-id': 'task.studentId', 'meal-plan': 'task.mealPlan' }
const nowMs = (state) => Date.parse(state.scheduleNow ?? new Date().toISOString())
const dateText = (state, value) => plainOf(formattersFor(state).date(value, { dateStyle: 'long' }))

/** The item's name as plain text. */
export const dueItemText = (state, notice) => (notice.id === 'deposit'
  ? acceptanceText(state, 'task.deposit', { deposit: plainOf(formattersFor(state).currency(state.acceptance.depositCents / 100)) })
  : acceptanceText(state, LABEL[notice.id]))

/** Days left, or days late, as one phrase in the student's language. */
export const dueWhenText = (state, notice) => (notice.level === 'overdue'
  ? acceptanceText(state, 'due.late', { count: Math.max(1, Math.abs(notice.days)) })
  : acceptanceText(state, 'due.days', { count: Math.max(0, notice.days) }))

export const noticesFor = (state) => (state.acceptance ? dueNotices(state.acceptance, nowMs(state)) : [])

/** The list of notices, or a line saying nothing is due. Nothing at all when the student has no offer. */
export const renderDueNotices = (state) => {
  if (!state.acceptance) return html``
  const m = (id, values) => acceptanceView(state, id, values), notices = noticesFor(state)
  return html`<section class="stack" aria-labelledby="due-title" data-due>
    <h3 id="due-title">${m('due.title')}</h3>
    ${notices.length ? html`<ul class="plain stack">${notices.map((notice) => html`<li data-due-item="${notice.id}" data-level="${notice.level}">
      <div class="row row--between"><strong>${notice.id === 'deposit'
        ? m('task.deposit', { deposit: plainOf(formattersFor(state).currency(state.acceptance.depositCents / 100)) }) : m(LABEL[notice.id])}</strong>
        ${statusPill({ label: acceptanceText(state, `due.level.${notice.level}`), tone: TONE[notice.level] })}<span aria-hidden="true">${GLYPH[notice.level]}</span></div>
      ${notice.level === 'expired' ? html`<small class="muted">${m('due.expired', { date: dateText(state, notice.dueAt) })}</small>`
        : html`<small class="muted">${m('due.on', { date: dateText(state, notice.dueAt) })} · ${dueWhenText(state, notice)}</small>`}
      ${notice.level === 'expired' ? '' : button({ label: m('due.open'), data: { action: 'navigate', route: 'home' } })}
    </li>`)}</ul>` : html`<p class="muted">${m('due.none')}</p>`}
  </section>`
}

/** One line on Home, only when the first thing due is soon or overdue. */
export const renderDueBanner = (state) => {
  const first = noticesFor(state).find((notice) => notice.level === 'soon' || notice.level === 'overdue')
  if (!first) return html``
  const m = (id, values) => acceptanceView(state, id, values)
  const values = { item: dueItemText(state, first), date: dateText(state, first.dueAt) }
  return html`<p class="notice" data-due-banner="${first.level}"><span aria-hidden="true">${GLYPH[first.level]}</span> ${m(first.level === 'overdue' ? 'due.bannerOverdue' : 'due.banner', values)} ${dueWhenText(state, first)}</p>`
}

/** Lines for the assistant: each pending item with its date and how long is left. */
export const dueLines = (state, notices) => (notices.length
  ? notices.map((notice) => (notice.level === 'expired'
    ? acceptanceText(state, 'assistant.dueExpired', { date: dateText(state, notice.dueAt) })
    : acceptanceText(state, 'assistant.dueLine', { item: dueItemText(state, notice), date: dateText(state, notice.dueAt), when: dueWhenText(state, notice) })))
  : [acceptanceText(state, 'assistant.dueNone')])
