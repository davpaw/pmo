import { eyebrow, html, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { TASK_IDS } from './acceptance-model.js'
import { renderDueNotices } from './due-view.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The connected Home card: the student's offer as the server reports it (highered.enrollment.offer). It shows the offer, the
 * tasks and their dates and the text-reminder state; it changes nothing. Acting happens through the assistant and the
 * proposal gate, so every step is confirmed and governed there. The saved housing request has no read yet, so it is not shown.
 * Only the fields the read returns are used, and the student's phone number is never one of them.
 */
const STATUSES = ['open', 'accepted', 'declined', 'expired']
const TASK_TONE = { open: 'info', completed: 'ok', overdue: 'danger', closed: 'neutral' }
const TASK_LABEL = { housing: 'task.housing', 'student-id': 'task.studentId', 'meal-plan': 'task.mealPlan' }
const dateText = (state, value) => plainOf(formattersFor(state).date(value, { dateStyle: 'long' }))
const moneyText = (state, cents) => plainOf(formattersFor(state).currency(cents / 100))

/**
 * The same shape the demo keeps, rebuilt from the read: an overdue task goes back to open (the notices derive overdue from
 * the date), and an expired offer goes back to open past its deadline (the notices derive expired).
 */
export const acceptanceFromRead = (data) => {
  if (!data || data.found === false || !STATUSES.includes(data.status) || !Number.isFinite(Date.parse(data.deadline))) return null
  const tasks = Object.fromEntries(TASK_IDS.filter((id) => data.tasks?.[id]).map((id) => {
    const task = data.tasks[id]
    return [id, { status: task.status === 'overdue' ? 'open' : task.status, dueAt: task.dueAt ?? data.deadline }]
  }))
  return {
    offerId: String(data.offerId ?? ''), depositCents: Number.isSafeInteger(data.depositCents) ? data.depositCents : 0, deadline: data.deadline,
    status: data.status === 'expired' ? 'open' : data.status, respondedAt: null, tasks, sms: { active: data.smsConsent?.active === true, number: null, history: [] },
    housing: { skipped: false, request: null }, idCard: null, mealPlan: null,
  }
}

export const renderConnectedOffer = (data, state) => {
  const m = (id, values) => acceptanceView(state, id, values)
  const acc = acceptanceFromRead(data)
  if (!acc) return html`<section class="card" aria-labelledby="offer-title" data-connected-offer="none">${eyebrow({ text: acceptanceText(state, 'offer.eyebrow') })}<h2 id="offer-title">${m('connected.title')}</h2><p class="muted">${m('connected.none')}</p></section>`
  const status = data.status
  // The server says expired: show it as expired even if this screen's clock is a moment behind the server's.
  const clock = status === 'expired' ? new Date(Math.max(Date.parse(state.scheduleNow ?? 0) || 0, Date.parse(acc.deadline) + 1)).toISOString() : state.scheduleNow
  const view = { ...state, acceptance: acc, scheduleNow: clock }
  return html`<section class="card" aria-labelledby="offer-title" data-connected-offer="${status}">
    ${eyebrow({ text: acceptanceText(state, 'offer.eyebrow') })}
    <h2 id="offer-title">${m('connected.title')}</h2>
    <p>${m('connected.summary', { status: acceptanceText(state, `connected.status.${status}`), deadline: dateText(state, acc.deadline), deposit: moneyText(state, acc.depositCents) })}</p>
    ${status === 'accepted' ? html`<ul class="plain stack">${Object.entries(data.tasks ?? {}).filter(([id]) => TASK_IDS.includes(id)).map(([id, task]) => html`<li data-task="${id}">
      <div class="row row--between"><strong>${id === 'deposit' ? m('task.deposit', { deposit: moneyText(state, acc.depositCents) }) : m(TASK_LABEL[id])}</strong>
        ${statusPill({ label: m(`task.status.${task.status}`), tone: TASK_TONE[task.status] ?? 'neutral' })}</div>
      <small class="muted">${m('task.due', { date: dateText(state, task.dueAt ?? data.deadline) })}</small></li>`)}</ul>` : ''}
    ${renderDueNotices(view)}
    <p>${m(acc.sms.active ? 'sms.statusOn' : 'sms.statusOff')}</p>
    ${status === 'open' || status === 'accepted' ? html`<p class="muted">${m('connected.act')}</p>` : ''}
  </section>`
}
