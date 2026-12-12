import { eyebrow, html, statusPill } from '@highered/shared-ui'
import { ACCEPTANCE_MESSAGES, acceptanceText, acceptanceView } from './acceptance-copy.js'
import { PLAN_CATALOG, TASK_IDS } from './acceptance-model.js'
import { emptyUi, renderAcceptance } from './acceptance-view.js'
import { HOUSING_UNIT, dataOf } from './connected-actions.js'
import { renderDueNotices } from './due-view.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The connected Home card: the student's offer as the server reports it (highered.enrollment.offer), with the same screens
 * as the demo (acceptance-view.js) and the actions in connected-actions.js. Each action is a request the student confirms
 * under "Your requests"; this file changes nothing. Only the fields the reads return are used, and the student's phone number
 * is never one of them.
 */
const STATUSES = ['open', 'accepted', 'declined', 'expired']
const dateText = (state, value) => plainOf(formattersFor(state).date(value, { dateStyle: 'long' }))

/**
 * The same shape the demo keeps, rebuilt from the reads: an overdue task goes back to open (the notices derive overdue from
 * the date), and an expired offer goes back to open past its deadline (the notices derive expired).
 */
export const acceptanceFromRead = (data, housing = null, ui = {}) => {
  if (!data || data.found === false || !STATUSES.includes(data.status) || !Number.isFinite(Date.parse(data.deadline))) return null
  const tasks = Object.fromEntries(TASK_IDS.filter((id) => data.tasks?.[id]).map((id) => {
    const task = data.tasks[id]
    return [id, { status: task.status === 'overdue' ? 'open' : task.status, dueAt: task.dueAt ?? data.deadline }]
  }))
  const saved = housing?.found === true && housing.status === 'requested' ? { purpose: 'housing-assignment-request', sleep: housing.sleep, guests: housing.guests, cleanliness: housing.cleanliness, smokes: housing.smokes === true, needsAccessibleRoom: housing.needsAccessibleRoom === true, ranks: housing.residenceRanks ?? [] } : null
  return {
    offerId: String(data.offerId ?? ''), depositCents: Number.isSafeInteger(data.depositCents) ? data.depositCents : 0, deadline: data.deadline,
    status: data.status === 'expired' ? 'open' : data.status, respondedAt: null, tasks, sms: { active: data.smsConsent?.active === true, number: null, history: [] },
    housing: { skipped: ui.skipHousing === true, request: saved },
    // The ID office moves the card on; this screen knows only that it was asked for. A completed meal-plan task shows as chosen without naming the plan.
    idCard: tasks['student-id']?.status === 'completed' ? { stage: null } : null,
    mealPlan: tasks['meal-plan']?.status === 'completed' ? { planId: 'on-file' } : null,
    finishable: Object.keys(data.ownerEvidence ?? {}).filter((id) => data.ownerEvidence[id] === true && tasks[id]?.status === 'open'),
  }
}

export const noticeText = (state, notice) => {
  if (!notice) return ''
  const m = (id, values) => acceptanceView(state, id, values)
  if (notice.kind === 'refused') {
    const key = `connected.reason.${notice.code}`
    const reason = acceptanceText(state, Object.hasOwn(ACCEPTANCE_MESSAGES['en-US'], key) ? key : 'connected.reason.other')
    return html`<p role="alert" data-connected-notice="refused"><span class="ds-pill ds-pill--danger">${m('connected.refused', { reason })}</span></p>`
  }
  const id = { sent: 'connected.sent', declineHousing: 'connected.sentDeclineHousing', finish: 'connected.sentFinish', partial: 'connected.partial' }[notice.kind]
  return id ? html`<p role="status" data-connected-notice="${notice.kind}">${m(id)}</p>` : ''
}

export const renderConnectedOffer = (data, state) => {
  const m = (id, values) => acceptanceView(state, id, values)
  const ui = { ...emptyUi(), ...(state.viewState?.acceptanceUi ?? {}) }
  const acc = acceptanceFromRead(data, dataOf(state, HOUSING_UNIT), ui)
  if (!acc) return html`<section class="card" aria-labelledby="offer-title" data-connected-offer="none">${eyebrow({ text: acceptanceText(state, 'offer.eyebrow') })}<h2 id="offer-title">${m('connected.title')}</h2><p>${m('connected.none')}</p></section>`
  const status = data.status
  // The server says expired: show it as expired even if this screen's clock is a moment behind the server's.
  const clock = status === 'expired' ? new Date(Math.max(Date.parse(state.scheduleNow ?? 0) || 0, Date.parse(acc.deadline) + 1)).toISOString() : state.scheduleNow
  const catalog = Array.isArray(data.plans) && data.plans.length ? data.plans.filter((plan) => plan && typeof plan.id === 'string' && Number.isSafeInteger(plan.priceCents)) : PLAN_CATALOG
  const view = { ...state, acceptance: acc, acceptanceUi: ui, acceptanceConnected: true, acceptanceCatalog: catalog, scheduleNow: clock }
  return html`<div class="stack" data-connected-offer="${status}">
    ${renderAcceptance(view)}
    ${status === 'open' || status === 'accepted' ? html`<p class="muted">${m('connected.act')}</p>` : ''}
    ${noticeText(state, ui.notice)}
    ${renderDueNotices(view)}
  </div>`
}

/** The saved housing request as its own small card; the form and the edit button live in the offer card. */
export const renderHousingRequest = (data, state) => {
  const m = (id, values) => acceptanceView(state, id, values)
  if (!data || data.found !== true) return html`<p>${m('housing.none')}</p>`
  const date = Number.isFinite(Date.parse(data.requestedAt)) ? dateText(state, data.requestedAt) : ''
  return html`<p data-housing-read="${data.status}">${statusPill({ label: m(data.status === 'withdrawn' ? 'housing.readWithdrawn' : 'housing.readSaved'), tone: data.status === 'withdrawn' ? 'neutral' : 'ok' })} ${date}</p>
    <p class="muted">${m('housing.savedNote')}</p>`
}
