import { button, html, statusPill } from '@highered/shared-ui'
import { chip } from '@highered/ui-kernel'
import { STUDENT, scheduleGroupFor, selectedOptionFor } from './data.js'
import { renderDueNotices } from './due-view.js'
import { CURRENT_CREDITS, closesOn, datesOf, emptyRegistrationUi, ruleIds, ruleOf } from './registration-model.js'
import { scheduleMessage } from './schedule-copy.js'
import { formattersFor, plainDayText, registrationOpen, timeRange } from './schedule-model.js'

/**
 * The full Registration and events screen: dates in date order with the past kept apart and a next step on each, every
 * schedule option on one table (rules the student must meet, rules they would like, and facts worth knowing), and a
 * confirmation that says what saving an option changes before it is saved. Words are in registration-copy.js; dates and
 * numbers come from the shared formatters (G-036). Saving is the module's existing choose-option action.
 */
const KIND_TONE = { class: 'neutral', appointment: 'info', registration: 'ok', deadline: 'warn', request: 'warn' }
const t = (state) => (id, values) => scheduleMessage(state, id, values)
export const registrationUiOf = (state) => ({ ...emptyRegistrationUi(), ...(state.resources ? state.viewState?.registrationUi : state.registrationUi) })

const dayText = (state, key) => formattersFor(state).date(key, { weekday: 'short', month: 'short', day: 'numeric' })
const monthYear = (state, value) => { const [year, month] = String(value).split('-').map(Number); return new Intl.DateTimeFormat(formattersFor(state).locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1))) }
const ruleText = (state, rule) => rule.label ?? t(state)(`registration.rule.${rule.id}`, { count: rule.count ?? 0, date: rule.finish ? monthYear(state, rule.finish) : '' })

export const eventRow = (state, event, past) => html`<li data-event="${event.id}" data-past="${String(past)}">
  <div class="row row--between"><strong>${dayText(state, event.day)}${event.start && html` · ${timeRange(state, event)}`}</strong>
    <span class="chips">${!past && statusPill({ label: t(state)('registration.countdown', { days: event.days }), tone: event.days <= 3 ? 'warn' : 'neutral' })}${statusPill({ label: t(state)(`kind.${event.kind}`), tone: KIND_TONE[event.kind] })}</span></div>
  <span>${event.title}${event.place && html` <small class="muted">${event.place}</small>`}</span>
  ${!past && event.route ? html`<p>${button({ label: t(state)(`registration.next.${event.route}`), data: { action: 'navigate', route: event.route } })}</p>` : ''}
</li>`

/** How many coming dates the screen shows before the student asks for all of them. */
export const DATES_SHOWN = 1
const dates = (state) => {
  const { upcoming, past } = datesOf(state), say = t(state), all = registrationUiOf(state).dates
  const shown = all ? upcoming : upcoming.slice(0, DATES_SHOWN), more = all || upcoming.length > DATES_SHOWN || past.length > 0
  return html`<section class="card" aria-labelledby="registration-events" data-registration-dates>
    <h2 id="registration-events">${say('registration.upcoming')}</h2>
    ${shown.length ? html`<ul class="plain stack">${shown.map((event) => eventRow(state, event, false))}</ul>` : html`<p class="muted">${say('registration.noUpcoming')}</p>`}
    ${all && past.length ? html`<details data-registration-past><summary>${say('registration.pastTitle', { count: past.length })}</summary><ul class="plain stack">${past.map((event) => eventRow(state, event, true))}</ul></details>` : ''}
    <div class="row">${more ? button({ label: say(all ? 'registration.fewerDates' : 'registration.allDates'), data: { action: 'registration-dates' }, attributes: { 'aria-expanded': String(all) } }) : ''}${button({ label: say('registration.viewSchedule'), data: { action: 'navigate', route: 'schedule' } })}</div>
  </section>`
}

const metCell = (state, rule) => (rule?.met === null ? html`<td style="text-align:start" data-rule-result="unchecked">${chip(t(state)('registration.cannotCheck'), 'info')}</td>` : rule ? html`<td style="text-align:start">${chip(t(state)(rule.met ? 'registration.met' : 'registration.notMet'), rule.met ? 'ok' : 'warn')}</td>` : html`<td class="muted" style="text-align:start">${t(state)('registration.notChecked')}</td>`)

const checkLine = (state, item) => html`<li>${chip(t(state)(`registration.check.${item.outcome}`), item.outcome === 'pass' ? 'ok' : 'info')} ${t(state)(`registration.check.${item.id}`)}${item.seats && html` <small>${t(state)('registration.check.seatsLeft', item.seats)}</small>`}</li>`

/** The comparison table, for the demonstration's options or the college's (`held` names and rule words are shown as written). */
export const compare = (state, group, selected, keys = {}) => {
  const say = t(state), savedKey = keys.savedKey ?? 'registration.saved', open = registrationUiOf(state).compare
  const toggle = button({ label: say(open ? 'registration.hideCompare' : 'registration.compareOptions'), data: { action: 'registration-compare' }, attributes: { 'aria-expanded': String(open) } })
  if (open) return html`<div class="stack">${toggle}${compareTable(state, group, selected, keys)}</div>`
  return html`<div class="stack"><ul class="plain stack" data-registration-options-list>${group.options.map((option) => html`<li data-option="${option.id}"><div class="row row--between">
    <span><strong>${say('registration.optionHead', { id: option.id, name: option.held ? option.name : say(`registration.name.${option.id}`) })}</strong> ${option.credits === null ? '' : say('registration.creditsShort', { count: option.credits })}</span>
    <button type="button" class="ds-button ds-button--${selected === option.id ? 'primary' : 'secondary'}" data-action="registration-pick" data-option="${option.id}" aria-pressed="${String(selected === option.id)}">${say(selected === option.id ? savedKey : 'registration.use', { id: option.id })}</button></div></li>`)}</ul>${toggle}</div>`
}

const compareTable = (state, group, selected, { savedKey = 'registration.saved', captionKey = 'registration.compareCaption' } = {}) => {
  const say = t(state), options = group.options, span = options.length + 1, traced = options.some((option) => option.trace.length)
  const section = (level, title) => ruleIds(options, level).length ? html`<tbody data-rules="${level}"><tr><th colspan="${span}" style="text-align:start">${say(title)}</th></tr>
    ${ruleIds(options, level).map((id) => html`<tr data-rule="${id}"><th scope="row" style="text-align:start">${ruleText(state, ruleOf(options.find((option) => ruleOf(option, id)), id))}</th>${options.map((option) => metCell(state, ruleOf(option, id)))}</tr>`)}</tbody>` : ''
  return html`<div class="table-wrap" role="region" tabindex="0" aria-label="${say('registration.scroll')}"><table class="data" data-registration-compare style="min-inline-size:44rem">
    <caption style="text-align:start">${say(captionKey)}</caption>
    <thead><tr><th scope="col" style="text-align:start"><span class="sr-only">${say('registration.compareTitle')}</span></th>${options.map((option) => html`<th scope="col" style="text-align:start" data-option-head="${option.id}">${say('registration.optionHead', { id: option.id, name: option.held ? option.name : say(`registration.name.${option.id}`) })}</th>`)}</tr></thead>
    <tbody><tr><th scope="row" style="text-align:start">${say('registration.row.credits')}</th>${options.map((option) => html`<td style="text-align:start" data-credits="${option.id}">${option.credits === null ? say('registration.server.noCredits') : formattersFor(state).number(option.credits)}</td>`)}</tr>
      <tr><th scope="row" style="text-align:start">${say('registration.row.classes')}</th>${options.map((option) => html`<td style="text-align:start"><ul class="plain">${option.courses.map((course) => html`<li><strong>${course.code}</strong> <small>${course.time}</small></li>`)}</ul></td>`)}</tr></tbody>
    ${section('must', 'registration.row.must')}${section('nice', 'registration.row.nice')}
    <tbody data-rules="note"><tr><th scope="row" style="text-align:start">${say('registration.row.know')}</th>${options.map((option) => {
      const notes = option.rules.filter((rule) => rule.level === 'note')
      return html`<td style="text-align:start">${notes.length ? html`<ul class="plain">${notes.map((rule) => html`<li>${ruleText(state, rule)}</li>`)}</ul>` : html`<span class="muted">${say('registration.noneKnow')}</span>`}</td>`
    })}</tr>
      ${traced ? html`<tr><th scope="row" style="text-align:start">${say('registration.row.checks')}</th>${options.map((option) => html`<td style="text-align:start"><details><summary>${say('registration.row.checks')}</summary><ul class="plain">${option.trace.map((item) => checkLine(state, item))}</ul></details></td>`)}</tr>` : ''}
      <tr><th scope="row" style="text-align:start">${say('registration.row.choose')}</th>${options.map((option) => html`<td style="text-align:start"><button type="button" class="ds-button ds-button--${selected === option.id ? 'primary' : 'secondary'}" data-action="registration-pick" data-option="${option.id}" aria-pressed="${String(selected === option.id)}">${say(selected === option.id ? savedKey : 'registration.use', { id: option.id })}</button></td>`)}</tr></tbody>
  </table></div>`
}

const confirm = (state, group, pending) => {
  const option = group.options.find((item) => item.id === pending)
  if (!option) return ''
  const say = t(state), closes = closesOn(state)
  return html`<section class="card stack" role="group" aria-labelledby="registration-confirm-title" data-registration-confirm="${option.id}">
    <h2 id="registration-confirm-title">${say('registration.confirmTitle', { id: option.id })}</h2>
    <p>${say('registration.confirmEffect', { id: option.id, count: option.credits, current: CURRENT_CREDITS })}</p>
    <p>${say('registration.confirmMoney')}</p>
    <p class="muted">${closes ? say('registration.confirmChange', { date: plainDayText(state, closes, { month: 'long', day: 'numeric', year: 'numeric' }) }) : say('registration.confirmChangeNoDate')}</p>
    <div class="row">${button({ label: say('registration.confirmYes', { id: option.id }), kind: 'primary', data: { action: 'choose-option', option: option.id } })}${button({ label: say('registration.confirmNo'), data: { action: 'registration-cancel' } })}</div>
  </section>`
}

export const renderRegistrationFull = (state) => {
  const say = t(state), group = scheduleGroupFor(state), selected = selectedOptionFor(state), ui = registrationUiOf(state)
  return html`<div class="stack" data-registration="full">
    <header><h1 id="registration-title">${say('registration.title')}</h1></header>
    ${state.acceptance ? html`<section class="card" aria-labelledby="due-title">${renderDueNotices(state)}</section>` : ''}
    ${dates(state)}
    ${registrationOpen(state) ? html`<section class="stack" aria-labelledby="registration-options">
      <h2 id="registration-options">${say(`registration.group.${group.id}.title`)}</h2>
      ${group.generated && html`<p>${chip(say('registration.generated'), 'ok')}</p>`}
      ${confirm(state, group, ui.pending)}
      ${compare(state, group, selected)}
    </section>` : html`<p class="notice">${say('registration.closed')}</p>`}
  </div>`
}
export { confirm as confirmDemo }
