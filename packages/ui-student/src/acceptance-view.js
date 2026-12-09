import { button, eyebrow, html, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { GUESTS, PLAN_CATALOG, RESIDENCES, SLEEP, daysUntil, offerState, tasksView } from './acceptance-model.js'
import { STUDENT } from './data.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * The acceptance journey on Home: the offer, a confirmation that says what accepting does, the housing-preferences form and
 * the list of what is due. Built from shared-ui patterns and the kernel's field classes; tokens only. Every word is in
 * acceptance-copy.js and every date and amount goes through the shared Intl formatters (G-036). A housing preference is a
 * request, never a room assignment, and the screen says so wherever it shows one.
 */
const TASK_LABEL = { housing: 'task.housing', 'student-id': 'task.studentId', 'meal-plan': 'task.mealPlan' }
const TONE = { open: 'info', completed: 'ok', overdue: 'danger', closed: 'neutral' }
const t = (state) => (id, values) => acceptanceView(state, id, values)
const nowMs = (state) => Date.parse(state.scheduleNow ?? new Date().toISOString())
const dateText = (state, value) => plainOf(formattersFor(state).date(value, { dateStyle: 'long' }))
const moneyText = (state, cents) => plainOf(formattersFor(state).currency(cents / 100))
export const emptyUi = () => ({ confirm: null, editHousing: false, draft: {}, errors: {} })
const uiOf = (state) => state.acceptanceUi ?? emptyUi()

const fieldError = (state, errors, name, id) => {
  const code = errors[name]
  return code ? html`<p class="muted" id="${id}" role="alert"><span class="ds-pill ds-pill--danger">${t(state)(name === 'smsNumber' ? 'error.number' : `error.${code}`)}</span></p>` : ''
}

const smsFields = (state, ui, { standalone = false } = {}) => {
  const m = t(state), draft = ui.draft
  return html`<fieldset class="field">
    <legend>${m('sms.legend')}</legend>
    <label><input type="checkbox" name="smsOn" ${draft.smsOn ? 'checked' : ''}> ${m('sms.on')}</label>
    <label for="${standalone ? 'sms-number-later' : 'sms-number'}">${m('sms.number')}</label>
    <input id="${standalone ? 'sms-number-later' : 'sms-number'}" name="smsNumber" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${draft.smsNumber ?? ''}" aria-invalid="${ui.errors.smsNumber ? 'true' : 'false'}" aria-describedby="${ui.errors.smsNumber ? 'sms-number-error' : ''}">
    ${fieldError(state, ui.errors, 'smsNumber', 'sms-number-error')}
    <p class="muted">${m('sms.hint')}</p>
  </fieldset>`
}

const confirmPanel = (state, ui, acc) => {
  const m = t(state), accept = ui.confirm === 'accept', deadline = dateText(state, acc.deadline)
  return html`<div class="card" role="group" aria-labelledby="offer-confirm-title" data-offer-confirm="${ui.confirm}">
    <h3 id="offer-confirm-title">${m(accept ? 'offer.accept' : 'offer.decline')}</h3>
    <p>${m(accept ? 'offer.confirmAccept' : 'offer.confirmDecline', { deadline })}</p>
    <div class="row">
      ${button({ label: accept ? m('offer.yesAccept') : m('offer.yesDecline'), kind: accept ? 'primary' : 'decline', data: { action: 'offer-confirm' } })}
      ${button({ label: m('offer.back'), data: { action: 'offer-back' } })}
    </div>
  </div>`
}

const openOffer = (state, acc, ui) => {
  const m = t(state), now = nowMs(state)
  return html`<form data-form="offer" class="stack" novalidate>
    <p>${m('offer.open', { deadline: dateText(state, acc.deadline), deposit: moneyText(state, acc.depositCents) })}
      ${statusPill({ label: m('offer.daysLeft', { count: Math.max(0, daysUntil(acc.deadline, now)) }), tone: daysUntil(acc.deadline, now) <= 3 ? 'warn' : 'info' })}</p>
    ${smsFields(state, ui)}
    ${ui.confirm ? confirmPanel(state, ui, acc) : html`<div class="row">
      ${button({ label: m('offer.accept'), kind: 'primary', data: { action: 'offer-ask', decision: 'accept' } })}
      ${button({ label: m('offer.decline'), data: { action: 'offer-ask', decision: 'decline' } })}
    </div>`}
  </form>`
}

const select = (state, errors, { name, label, options, value = '', blank }) => {
  const id = `housing-${name}`
  return html`<div class="field"><label for="${id}">${label}</label>
    <select id="${id}" name="${name}" aria-invalid="${errors[name] ? 'true' : 'false'}" aria-describedby="${errors[name] ? `${id}-error` : ''}">
      <option value="">${blank}</option>
      ${options.map((option) => html`<option value="${option.id}" ${option.id === value ? 'selected' : ''}>${option.label}</option>`)}
    </select>${fieldError(state, errors, name, `${id}-error`)}</div>`
}

const housingForm = (state, acc, ui) => {
  const m = t(state), errors = ui.errors, draft = ui.housing ?? ui.draft.housing ?? {}
  const opt = (group, ids) => ids.map((id) => ({ id, label: m(`${group}.${id}`) }))
  const rankOptions = RESIDENCES.map((residence) => ({ id: residence.id, label: residence.name }))
  const ranks = draft.ranks ?? []
  return html`<form data-form="housing-preferences" class="stack" novalidate>
    <h3>${m('housing.title')}</h3>
    <p>${m('housing.intro', { deadline: dateText(state, acc.deadline) })}</p>
    ${select(state, errors, { name: 'sleep', label: m('housing.sleep'), options: opt('sleep', SLEEP), value: draft.sleep, blank: m('housing.choose') })}
    ${select(state, errors, { name: 'guests', label: m('housing.guests'), options: opt('guests', GUESTS), value: draft.guests, blank: m('housing.choose') })}
    ${select(state, errors, { name: 'cleanliness', label: m('housing.cleanliness'), options: [1, 2, 3, 4, 5].map((n) => ({ id: String(n), label: String(n) })), value: String(draft.cleanliness ?? ''), blank: m('housing.choose') })}
    ${select(state, errors, { name: 'smokes', label: m('housing.smokes'), options: [{ id: 'no', label: m('no') }, { id: 'yes', label: m('yes') }], value: draft.smokes, blank: m('housing.choose') })}
    <fieldset class="field">
      <label><input type="checkbox" name="needsAccessibleRoom" ${draft.needsAccessibleRoom ? 'checked' : ''}> ${m('housing.accessible')}</label>
      <label><input type="checkbox" name="accessibleRoomConsent" ${draft.accessibleRoomConsent ? 'checked' : ''} aria-invalid="${errors.accessibleRoomConsent ? 'true' : 'false'}" aria-describedby="${errors.accessibleRoomConsent ? 'housing-consent-error' : ''}"> ${m('housing.accessibleConsent')}</label>
      ${fieldError(state, errors, 'accessibleRoomConsent', 'housing-consent-error')}
    </fieldset>
    ${[1, 2, 3].map((n) => select(state, {}, { name: `rank${n}`, label: m(`housing.rank${n}`), options: rankOptions, value: ranks[n - 1], blank: m('housing.noChoice') }))}
    ${fieldError(state, errors, 'ranks', 'housing-ranks-error')}
    <div class="row">
      ${button({ label: m('housing.save'), kind: 'primary', type: 'submit' })}
      ${acc.tasks.housing?.status === 'open' ? button({ label: m('housing.skip'), data: { action: 'housing-skip' } }) : ''}
    </div>
  </form>`
}

const savedRequest = (state, acc) => {
  const m = t(state), request = acc.housing.request
  const names = request.ranks.map((id) => RESIDENCES.find((residence) => residence.id === id)?.name).filter(Boolean)
  return html`<div class="stack" data-housing-saved>
    <h3>${m('housing.saved')}</h3>
    <p>${m('housing.summary', { sleep: acceptanceText(state, `sleep.${request.sleep}`), guests: acceptanceText(state, `guests.${request.guests}`), cleanliness: request.cleanliness })}</p>
    <p>${names.length ? m('housing.ranks', { list: plainOf(formattersFor(state).list(names)) }) : m('housing.noRanks')}</p>
    ${request.needsAccessibleRoom ? html`<p>${m('housing.accessibleSaved')}</p>` : ''}
    <p class="muted">${m('housing.savedNote')}</p>
    ${button({ label: m('housing.edit'), data: { action: 'housing-edit' } })}
  </div>`
}

const smsStatus = (state, acc, ui) => {
  const m = t(state)
  // Connected: the opt-in is part of answering the offer; later the student can only turn the reminders off.
  if (state.acceptanceConnected) return acc.sms.active
    ? html`<p>${m('sms.statusOn')} ${button({ label: m('sms.turnOff'), data: { action: 'sms-off' } })}</p>`
    : html`<p>${m('sms.statusOff')} ${m('connected.smsLater')}</p>`
  return acc.sms.active
    ? html`<p>${m('sms.statusOn')} ${button({ label: m('sms.turnOff'), data: { action: 'sms-off' } })}</p>`
    : html`<form data-form="sms-settings" class="stack" novalidate><p>${m('sms.statusOff')}</p>${smsFields(state, ui, { standalone: true })}${button({ label: m('sms.turnOn'), type: 'submit' })}</form>`
}

const idForm = (state, ui) => {
  const m = t(state), errors = ui.errors ?? {}
  return html`<form data-form="connected-id" class="stack" novalidate><div class="field"><label for="id-photo-ref">${m('connected.photo')}</label>
    <input id="id-photo-ref" name="photoRef" maxlength="200" autocomplete="off" value="${ui.draft?.photoRef ?? ''}" aria-invalid="${errors.photo ? 'true' : 'false'}" aria-describedby="id-photo-help${errors.photo ? ' id-photo-error' : ''}">
    <p class="muted" id="id-photo-help">${m('connected.photoHelp')}</p>${fieldError(state, errors, 'photo', 'id-photo-error')}</div>
    ${button({ label: m('connected.idRequest'), kind: 'primary', type: 'submit' })}</form>`
}

const idSection = (state, acc, ui) => {
  const m = t(state)
  const card = html`<div class="card" role="img" aria-label="${acceptanceText(state, 'id.cardLabel')}" data-id-card>
    <strong>${STUDENT.name}</strong><br><small>${STUDENT.program}</small><br>${statusPill({ label: m('id.notActive'), tone: 'warn' })}</div>`
  return html`<section class="stack" aria-labelledby="id-title" data-section="student-id">
    <h3 id="id-title">${m('id.title')}</h3>
    ${acc.idCard
      ? html`<p><strong>${m('id.requested')}</strong> ${acc.idCard.stage ? m('id.stage', { stage: acceptanceText(state, `stage.${acc.idCard.stage}`) }) : ''}</p>${card}<p class="muted">${m('id.pickup')}</p>`
      : state.acceptanceConnected ? html`<p>${m('id.intro')}</p>${card}${idForm(state, ui)}`
      : html`<p>${m('id.intro')}</p>${card}<p class="muted">${m('id.photoDemo')}</p>${button({ label: m('id.request'), kind: 'primary', data: { action: 'id-request' } })}`}
  </section>`
}

const mealSection = (state, acc) => {
  const m = t(state), chosen = acc.mealPlan?.planId
  return html`<section class="stack" aria-labelledby="meal-title" data-section="meal-plan">
    <h3 id="meal-title">${m('meal.title')}</h3>
    <p>${m('meal.intro', { deadline: dateText(state, acc.deadline) })}</p>
    <ul class="plain grid" aria-label="${acceptanceText(state, 'meal.compare')}">${(state.acceptanceCatalog ?? PLAN_CATALOG).map((plan) => html`<li class="card" data-plan="${plan.id}">
      <strong>${plan.name}</strong>
      <span>${m('meal.swipes', { count: plan.swipes })}</span>
      <span>${m('meal.flex', { amount: moneyText(state, plan.flexCents) })}</span>
      <span>${m('meal.price', { amount: moneyText(state, plan.priceCents) })}</span>
      ${chosen === plan.id ? statusPill({ label: m('meal.chosen'), tone: 'ok' }) : ''}
      <button type="button" class="ds-button ds-button--${chosen === plan.id ? 'primary' : 'secondary'}" data-action="plan-choose" data-plan="${plan.id}" aria-pressed="${String(chosen === plan.id)}">${m('meal.choose', { name: plan.name })}</button>
    </li>`)}</ul>
    <p class="muted">${chosen ? m('meal.saved') : m('meal.none')}</p>
  </section>`
}

const taskList = (state, acc, ui) => {
  const m = t(state), tasks = tasksView(acc, nowMs(state))
  const housing = acc.tasks.housing
  return html`<section class="stack" aria-labelledby="tasks-title">
    <h3 id="tasks-title">${m('tasks.title')}</h3>
    <ul class="plain stack">${tasks.map((task) => html`<li data-task="${task.id}">
      <div class="row row--between"><strong>${task.id === 'deposit' ? m('task.deposit', { deposit: moneyText(state, acc.depositCents) }) : m(TASK_LABEL[task.id])}</strong>
        ${statusPill({ label: m(`task.status.${task.status}`), tone: TONE[task.status] })}</div>
      <small class="muted">${m('task.due', { date: dateText(state, task.dueAt) })}</small>
      ${task.id === 'deposit' ? html`<p class="muted">${m('task.depositNote')}</p>` : ''}
      ${acc.finishable?.includes(task.id) ? html`<p class="muted">${m('connected.finishNote')} ${button({ label: m('connected.finish'), data: { action: 'task-finish', task: task.id } })}</p>` : ''}
    </li>`)}</ul>
    ${acc.housing.request && (housing?.status === 'completed' || state.acceptanceConnected) && !ui.editHousing ? savedRequest(state, acc)
      : acc.housing.skipped && !ui.editHousing ? html`<p>${m('housing.skipped', { deadline: dateText(state, acc.deadline) })} ${button({ label: m('housing.resume'), data: { action: 'housing-edit' } })}</p>`
      : housingForm(state, acc, ui)}
    ${idSection(state, acc, ui)}
    ${mealSection(state, acc)}
    ${smsStatus(state, acc, ui)}
  </section>`
}

/** The acceptance card, or nothing when the student has no offer. */
export const renderAcceptance = (state) => {
  const acc = state.acceptance
  if (!acc) return html``
  const m = t(state), ui = uiOf(state), status = offerState(acc, nowMs(state))
  const body = status === 'open' ? openOffer(state, acc, ui)
    : status === 'accepted' ? html`<p>${m('offer.acceptedIntro', { deadline: dateText(state, acc.deadline) })}</p>${taskList(state, acc, ui)}`
    : html`<p>${m(status === 'declined' ? 'offer.declined' : 'offer.expired', { deadline: dateText(state, acc.deadline) })}</p>`
  return html`<section class="card" aria-labelledby="offer-title" data-acceptance="${status}">
    ${eyebrow({ text: acceptanceText(state, 'offer.eyebrow') })}
    <h2 id="offer-title">${status === 'accepted' ? m('offer.accepted') : m('offer.title')}</h2>
    ${body}
  </section>`
}
