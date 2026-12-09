import { button, eyebrow, html, statusPill } from '@highered/shared-ui'
import { OUTCOME, chip } from '@highered/ui-kernel'
import { STUDENT, scheduleGroupFor, selectedOptionFor } from './data.js'
import { scheduleMessage } from './schedule-copy.js'
import { renderDueNotices } from './due-view.js'
import { addDays, eventsFor, formattersFor, itemsOn, plainDayText, registrationOpen, shownDay, timeRange, todayKey, weekDays } from './schedule-model.js'

/**
 * The Schedule route (a day view and a week view), the Today card on Home, and the Registration and important events
 * widget. Built from shared-ui patterns (button, statusPill, eyebrow) and the kernel's existing classes; tokens only.
 * Dates use the shared Intl formatters for the student's locale and time zone; wording is in schedule-copy.js (G-036).
 */
const VIEWS = ['day', 'week']
const KIND_TONE = { class: 'neutral', appointment: 'info', registration: 'ok', deadline: 'warn', request: 'warn' }

const text = (state) => (id, values) => scheduleMessage(state, id, values)

/** A day key as the student's locale writes it. Day keys are already in the student's time zone, so they format as dates. */
const dayText = (state, key, options) => formattersFor(state).date(key, options)

const itemList = (state, items) => html`<ul class="plain stack">${items.map((item) => html`<li data-kind="${item.kind}" data-item="${item.id}">
  <div class="row row--between"><strong>${timeRange(state, item)}</strong>${statusPill({ label: text(state)(`kind.${item.kind}`), tone: KIND_TONE[item.kind] })}</div>
  <span>${item.title}${item.place && html` <small class="muted">${item.place}</small>`}</span>
</li>`)}</ul>`

const toggle = (state, view) => html`<div class="row" role="group" aria-label="${text(state)('view.label')}">
  ${VIEWS.map((id) => html`<button type="button" class="ds-button ds-button--${view === id ? 'primary' : 'secondary'}" data-action="schedule-view" data-view="${id}" aria-pressed="${String(view === id)}">${text(state)(`view.${id}`)}</button>`)}
</div>`

const moves = (state, view) => {
  const t = text(state), unit = view === 'week' ? 'Week' : 'Day'
  return html`<div class="row" role="group" aria-label="${t('move.label')}">
    ${button({ label: t(`move.previous${unit}`), data: { action: 'schedule-step', direction: '-1' } })}
    ${button({ label: t(view === 'week' ? 'schedule.thisWeek' : 'schedule.today'), data: { action: 'schedule-today' } })}
    ${button({ label: t(`move.next${unit}`), data: { action: 'schedule-step', direction: '1' } })}
  </div>`
}

const dayView = (state, key, today, events) => {
  const items = itemsOn(state, key, events)
  return html`<section class="card" data-day="${key}" aria-labelledby="schedule-range">
    ${key === today && html`<p>${statusPill({ label: text(state)('schedule.today'), tone: 'info' })}</p>`}
    ${items.length ? itemList(state, items) : html`<p class="muted">${text(state)('schedule.empty')}</p>`}
  </section>`
}

const weekView = (state, days, today, events) => html`<div class="grid">${days.map((key) => {
  const items = itemsOn(state, key, events)
  return html`<section class="card" data-day="${key}" ${key === today ? html`aria-current="date"` : ''} aria-labelledby="day-${key}">
    <div class="row row--between"><h3 id="day-${key}">${dayText(state, key, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>${key === today && statusPill({ label: text(state)('schedule.today'), tone: 'info' })}</div>
    <p class="muted">${text(state)('schedule.dayCount', { count: items.length })}</p>
    ${items.length ? itemList(state, items) : ''}
  </section>`
})}</div>`

export const renderSchedule = (state) => {
  const t = text(state)
  const view = VIEWS.includes(state.scheduleView) ? state.scheduleView : 'day'
  const key = shownDay(state), today = todayKey(state), events = eventsFor(state)
  const days = weekDays(key, formattersFor(state).locale)
  const range = view === 'week'
    ? t('schedule.weekOf', { start: plainDayText(state, days[0], { month: 'long', day: 'numeric' }), end: plainDayText(state, days[6], { month: 'long', day: 'numeric', year: 'numeric' }) })
    : dayText(state, key, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  return html`<div class="stack" data-schedule-view="${view}">
    <header>${eyebrow({ text: STUDENT.term })}<h1>${t('schedule.title')}</h1><p class="muted">${t('schedule.intro')}</p></header>
    <div class="row row--between">${toggle(state, view)}${moves(state, view)}</div>
    <h2 id="schedule-range" aria-live="polite">${range}</h2>
    ${view === 'week' ? weekView(state, days, today, events) : dayView(state, key, today, events)}
    <p>${button({ label: t('registration.link'), data: { action: 'navigate', route: 'registration' } })}</p>
  </div>`
}

/** The Today card on Home: the student's own day, with a way into the full schedule. */
export const renderTodayCard = (state) => {
  const t = text(state), today = todayKey(state), items = itemsOn(state, today)
  return html`<section class="card" aria-labelledby="today-title" data-today>
    <h2 id="today-title">${t('home.today')}</h2>
    <p class="muted">${dayText(state, today, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
    ${items.length ? itemList(state, items) : html`<p class="muted">${t('home.todayEmpty')}</p>`}
    <p>${button({ label: t('home.openSchedule'), data: { action: 'navigate', route: 'schedule' } })}</p>
  </section>`
}

const eventRows = (state, events, today) => html`<ul class="plain stack">${events.map((event) => html`<li data-event="${event.id}">
  <div class="row row--between"><strong>${dayText(state, event.day, { weekday: 'short', month: 'short', day: 'numeric' })}${event.start && html` · ${timeRange(state, event)}`}</strong>
    <span class="chips">${event.day < today && statusPill({ label: text(state)('registration.past'), tone: 'neutral' })}${statusPill({ label: text(state)(`kind.${event.kind}`), tone: KIND_TONE[event.kind] })}</span></div>
  <span>${event.title}${event.place && html` <small class="muted">${event.place}</small>`}</span>
</li>`)}</ul>`

// A reason can be a whole sentence, longer still in Spanish or at large text: the shared chip never wraps, so these wrap inside the card.
const WRAP = 'white-space:normal;max-inline-size:100%;min-inline-size:0;overflow-wrap:anywhere;border-radius:var(--radius-md)'
const reasonChip = (line, tone) => html`<span class="chip chip--${tone}" style="${WRAP}">${line}</span>`
const optionCard = (state, option, selected) => {
  const t = text(state)
  return html`<article class="card option ${selected === option.id ? 'is-selected' : ''}" aria-labelledby="opt-${option.id}">
    <h3 id="opt-${option.id}">${t('registration.option', { id: option.id, name: option.name })}</h3>
    <p class="muted">${t('registration.credits', { count: option.credits })}</p>
    <ul class="plain">${option.courses.map((course) => html`<li class="today"><strong>${course.code}</strong><span>${course.title}<small>${course.time}</small></span></li>`)}</ul>
    <div class="chips">${option.met.map((line) => reasonChip(line, 'ok'))}${option.tradeoffs.map((line) => reasonChip(line, 'warn'))}</div>
    <details><summary>${t('registration.trace')}</summary>
      <ul class="plain">${option.trace.map((item) => html`<li>${chip(...OUTCOME[item.outcome])} ${item.rule}${item.note && html`<small>${item.note}</small>`}</li>`)}</ul>
    </details>
    <button type="button" class="ds-button ds-button--${selected === option.id ? 'primary' : 'secondary'}" data-action="choose-option" data-option="${option.id}" aria-pressed="${String(selected === option.id)}">
      ${selected === option.id ? t('registration.saved') : t('registration.use', { id: option.id })}
    </button>
  </article>`
}

/**
 * The Registration and important events widget. `compact` is the Home card: the next dates and a way in. The full
 * widget (the registration route) adds every date and, while the registration choice is open, the options with their
 * rule traces and the Use button. Choosing is the module's existing choose-option action, unchanged.
 */
export const renderRegistration = (state, { compact = false } = {}) => {
  const t = text(state), today = todayKey(state), events = eventsFor(state)
  const open = registrationOpen(state), selected = selectedOptionFor(state), group = scheduleGroupFor(state)
  if (compact) {
    const next = events.filter((event) => event.day >= today && event.day <= addDays(today, 14)).slice(0, 4)
    const choosing = open && !selected
    return html`<section class="card" aria-labelledby="registration-title" data-registration="compact">
      <h2 id="registration-title">${t('registration.title')}</h2>
      <p class="muted">${t('registration.intro')}</p>
      ${renderDueNotices(state)}
      ${next.length ? eventRows(state, next, today) : html`<p class="muted">${t('registration.none')}</p>`}
      ${choosing && html`<p>${t('registration.openChoice')}</p>`}
      <div class="row">${button({ label: choosing ? t('registration.compare') : t('registration.link'), kind: choosing ? 'primary' : 'secondary', data: { action: 'navigate', route: 'registration' } })}</div>
    </section>`
  }
  return html`<div class="stack" data-registration="full">
    <header><h1 id="registration-title">${t('registration.title')}</h1><p class="muted">${t('registration.intro')}</p></header>
    ${state.acceptance ? html`<section class="card" aria-labelledby="due-title">${renderDueNotices(state)}</section>` : ''}
    <section class="card" aria-labelledby="registration-events">
      <h2 id="registration-events">${t('registration.events')}</h2>
      ${events.length ? eventRows(state, events, today) : html`<p class="muted">${t('registration.none')}</p>`}
      <p>${button({ label: t('registration.viewSchedule'), data: { action: 'navigate', route: 'schedule' } })}</p>
    </section>
    ${open ? html`<section class="stack" aria-labelledby="registration-options">
      <h2 id="registration-options">${group.title}</h2><p class="muted">${group.intro}</p>
      ${group.generated && html`<p>${chip(t('registration.generated'), 'ok')}</p>`}
      <div class="grid grid--3">${group.options.map((option) => optionCard(state, option, selected))}</div>
    </section>` : html`<p class="notice">${t('registration.closed')}</p>`}
  </div>`
}
